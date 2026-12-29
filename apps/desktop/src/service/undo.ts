/** Undoing what turns changed: which files, whether anyone is working in them, and the record of it. */
import { changedFiles, turnPatches, YokaiError } from '@yokai/workbench-contract';
import type { AgentTurn } from '@yokai/workbench-contract';
import * as files from '../agents/undo';
import type { UndoTurn } from '../agents/undo';
import { exclusive, within } from '../projects/workspace-git';
import { agents } from './agents';
import { quitting, snapshots } from './runtime';
import { workspaceRoots } from './workspaces';

function asUndoTurn({ id, startedAt, elapsedMs, undone, toolCalls, turnDiff }: AgentTurn): UndoTurn {
  const patches = turnDiff ? turnPatches(turnDiff) : undefined;
  return { id, startedAt, undone, ...(startedAt !== undefined && elapsedMs !== undefined && { endedAt: startedAt + elapsedMs }),
    reported: [...patches ?? [], ...changedFiles(toolCalls ?? [])].map(({ path }) => path) };
}

function idleThread(sessionId: string) {
  const session = agents.snapshot().sessions.find(({ id }) => id === sessionId);
  if (!session) throw new YokaiError('NOT_FOUND', 'This thread is unavailable.');
  if (session.movedTo || session.worktree?.removed) throw new YokaiError('FORBIDDEN', 'The files of this thread are not here.');
  if (agents.runningSessions().includes(sessionId)) throw new YokaiError('BUSY', 'Stop or finish the current turn first.');
  return session;
}

/** A thread at work in any of these folders. */
async function busyThread(roots: readonly string[]) {
  for (const id of agents.runningSessions()) {
    const theirs = await workspaceRoots({ kind: 'thread', sessionId: id }).catch(() => []);
    if (theirs.some((root) => roots.some((mine) => within(root, mine) || within(mine, root)))) {
      return agents.snapshot().sessions.find((session) => session.id === id)?.title;
    }
  }
  return undefined;
}

const threadFolders = async (sessionId: string) => {
  const roots = await workspaceRoots({ kind: 'thread', sessionId });
  if (!roots.length) throw new YokaiError('NOT_FOUND', 'This thread’s folder is no longer known.');
  return roots;
};

/** The turns from this one on, and those of the other threads. A fork repeats turns, which are not another thread's. */
function turnsFrom(sessionId: string, turnId: string) {
  const session = idleThread(sessionId);
  if (session.undone) throw new YokaiError('INVALID_INPUT', 'Redo or go on from the last undo first.');
  const turns = session.turns.slice(Math.max(session.turns.findIndex(({ id }) => id === turnId), 0));
  if (turns[0]?.id !== turnId || turns[0].snapshot !== 'saved' || turns.some(({ snapshot }) => snapshot === 'missing')) {
    throw new YokaiError('NOT_FOUND', 'Yokai does not have the files from before this turn.');
  }
  const own = new Set(session.turns.map(({ id }) => id));
  return { turns: turns.map(asUndoTurn), others: agents.snapshot().sessions.flatMap(({ title, turns: theirs }) =>
    theirs.filter(({ id, snapshot }) => snapshot === 'saved' && !own.has(id)).map((turn) => ({ ...asUndoTurn(turn), thread: title }))) };
}

export async function previewUndo(sessionId: string, turnId: string) {
  const { turns, others } = turnsFrom(sessionId, turnId);
  const roots = await threadFolders(sessionId);
  const busy = await busyThread(roots);
  return { files: await files.previewUndo(snapshots, roots, turns, others), ...(busy && { busy }) };
}

/** Runs once no agent, and no other Git action of Yokai's, is at work in the folders. */
async function alone(sessionId: string, work: (roots: string[]) => Promise<void>) {
  if (quitting) throw new YokaiError('CANCELLED', 'Workbench is closing');
  const roots = await threadFolders(sessionId);
  await agents.whileIdle(sessionId, () => exclusive(roots, async () => {
    const busy = await busyThread(roots);
    if (busy) throw new YokaiError('BUSY', `“${busy}” is working in this folder. Wait for it to finish.`);
    await work(roots);
  }));
  return null;
}

export const undoTurns = (sessionId: string, turnId: string, picked: { path: string; version: string }[]) => alone(sessionId, async (roots) => {
  const { turns, others } = turnsFrom(sessionId, turnId);
  agents.setUndone(sessionId, await files.undo(snapshots, sessionId, roots, turns, others, picked));
});

export const redoTurns = (sessionId: string) => alone(sessionId, async (roots) => {
  const { undone } = idleThread(sessionId);
  if (!undone) throw new YokaiError('NOT_FOUND', 'There is nothing to redo.');
  await files.redo(snapshots, sessionId, roots, undone);
  agents.setUndone(sessionId, undefined);
});
