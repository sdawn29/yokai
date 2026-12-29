/** What going back to before a turn does to each file, and doing it. */
import path from 'node:path';
import { undoLimits, YokaiError } from '@yokai/workbench-contract';
import type { AgentSession, UndoFile } from '@yokai/workbench-contract';
import { applySteps, noted } from '../projects/file-snapshots';
import type { Entry, FileSnapshots, Step, Store } from '../projects/file-snapshots';

type Undone = NonNullable<AgentSession['undone']>;

export interface UndoTurn {
  id: string;
  startedAt?: number;
  /** Absent while it runs, or when Yokai closed during it. */
  endedAt?: number;
  /** Files whose change by this turn was already undone. */
  undone?: readonly string[];
  /** Files the agent itself said it edited. */
  reported: readonly string[];
}
export interface OtherTurn extends UndoTurn { thread: string }

interface Planned { store: Store; path: string; file: UndoFile; from?: Entry; to?: Entry; turns: string[] }

const same = (a?: Entry, b?: Entry) => a?.id === b?.id && a?.mode === b?.mode;
const version = (entry?: Entry) => entry ? `${entry.mode}:${entry.id}` : 'none';
const reports = (turn: UndoTurn, filename: string) => turn.reported.some((name) => name === filename || filename.endsWith(`/${name}`));

/** The files changed by `turns`, which run from the one gone back to up to the last, that are not as they were before it. */
async function planStore(store: Store, turns: readonly UndoTurn[], others: readonly OtherTurn[]) {
  const target = await store.ref(`turns/${turns[0]!.id}/before`);
  if (!target) throw new YokaiError('NOT_FOUND', 'Yokai no longer has the files from before this turn.');
  const current = await store.tree();
  const differs = new Map((await store.changes(target, current)).map((change) => [change.path, change]));
  if (!differs.size) return [];
  const starts = await Promise.all(turns.map(({ id }) => store.ref(`turns/${id}/before`)));
  const touched = new Map<string, { left?: Entry; turns: UndoTurn[]; edited: boolean }>();
  for (const [index, turn] of turns.entries()) {
    const start = starts[index];
    if (!start) continue;
    // Yokai closed during it, so all there is to go by is what came next.
    const end = await store.ref(`turns/${turn.id}/after`) ?? starts.slice(index + 1).find(Boolean) ?? current;
    for (const { path: name, before, after } of await store.changes(start, end)) {
      const differing = differs.get(name);
      if (!differing || turn.undone?.includes(path.join(store.root, name))) continue;
      const known = touched.get(name);
      const edited = known?.edited || !same(before, known ? known.left : differing.before);
      touched.set(name, { left: after, turns: [...known?.turns ?? [], turn], edited });
    }
  }
  const threads = await changedByOthers(store, turns[0]!, others, touched, current);
  const counts = await store.counts(current, target);
  return [...touched].map(([name, { left, turns: by, edited }]): Planned => {
    const { before: to, after: from } = differs.get(name)!;
    const thread = threads.get(name);
    const large = to?.mode === noted || from?.mode === noted;
    return { store, path: name, from, to, turns: by.map(({ id }) => id), file: {
      path: path.join(store.root, name), version: version(from), effect: large ? 'none' : to ? 'restore' : 'delete',
      ...(!large && counts.get(name)),
      ...(thread ? { since: { thread } } : (edited || !same(from, left)) && { since: {} }),
    } };
  });
}

/** Which of these files another thread changed since, and its title. */
async function changedByOthers(store: Store, first: UndoTurn, others: readonly OtherTurn[],
  touched: ReadonlyMap<string, { turns: UndoTurn[] }>, current: string) {
  const threads = new Map<string, string>();
  const end = (turn: UndoTurn) => turn.endedAt ?? Infinity;
  for (const other of others) {
    if (end(other) < (first.startedAt ?? 0)) continue;
    const start = await store.ref(`turns/${other.id}/before`);
    if (!start) continue;
    for (const { path: name } of await store.changes(start, await store.ref(`turns/${other.id}/after`) ?? current)) {
      const filename = path.join(store.root, name);
      const mine = touched.get(name);
      if (!mine || other.undone?.includes(filename)) continue;
      // While two agents work side by side each one's copies hold the other's changes, so what they reported decides.
      const together = mine.turns.filter((turn) => (turn.startedAt ?? 0) < end(other) && (other.startedAt ?? 0) < end(turn));
      const onlyMine = together.length === mine.turns.length && together.some((turn) => reports(turn, filename)) && !reports(other, filename);
      if (!onlyMine) threads.set(name, other.thread);
    }
  }
  return threads;
}

async function plan(stores: readonly Store[], turns: readonly UndoTurn[], others: readonly OtherTurn[]) {
  const found = (await Promise.all(stores.map((store) => planStore(store, turns, others)))).flat();
  if (found.length > undoLimits.files) throw new YokaiError('INVALID_INPUT', `More than ${undoLimits.files} files changed since. Use Git to go back.`);
  return found.sort((a, b) => a.file.path.localeCompare(b.file.path));
}

export function previewUndo(snapshots: FileSnapshots, roots: readonly string[], turns: readonly UndoTurn[], others: readonly OtherTurn[]) {
  return snapshots.use(roots, async (stores) => (await plan(stores, turns, others)).map(({ file }) => file));
}

/** Puts back the picked files. What was there is copied first, for `redo`. */
export function undo(snapshots: FileSnapshots, sessionId: string, roots: readonly string[], turns: readonly UndoTurn[],
  others: readonly OtherTurn[], picked: readonly { path: string; version: string }[]): Promise<Undone> {
  return snapshots.use(roots, async (stores) => {
    const files = new Map((await plan(stores, turns, others)).map((item) => [item.file.path, item]));
    const steps = picked.map(({ path: name, version: seen }) => {
      const item = files.get(name);
      // Never over something the person was not shown.
      if (!item || item.file.version !== seen || item.file.effect === 'none') {
        throw new YokaiError('CANCELLED', `${path.basename(name)} changed just now. No file was changed. Look at the list again.`);
      }
      return item;
    });
    for (const store of stores) await store.setRef(`undo/${sessionId}/before`, await store.tree());
    await applySteps(steps);
    for (const store of stores) await store.setRef(`undo/${sessionId}/after`, await store.tree());
    return { turnId: turns[0]!.id, turns: turns.flatMap(({ id }) => {
      const paths = steps.filter((step) => step.turns.includes(id)).map(({ file }) => file.path);
      return paths.length ? [{ id, paths }] : [];
    }) };
  });
}

/** Brings back what `undo` took away. A file changed since then is not written over. */
export function redo(snapshots: FileSnapshots, sessionId: string, roots: readonly string[], undone: Undone) {
  const paths = new Set(undone.turns.flatMap((turn) => turn.paths));
  return snapshots.use(roots, async (stores) => {
    const steps: Step[] = [];
    for (const store of stores) {
      const [before, after] = [await store.ref(`undo/${sessionId}/before`), await store.ref(`undo/${sessionId}/after`)];
      if (!before || !after) throw new YokaiError('NOT_FOUND', 'Yokai no longer has the files from before the undo.');
      const mine = (await store.changes(after, before)).filter((change) => paths.has(path.join(store.root, change.path)));
      const since = new Set((await store.changes(after, await store.tree())).map((change) => change.path));
      const edited = mine.find((change) => since.has(change.path));
      if (edited) throw new YokaiError('INVALID_INPUT', `${path.basename(edited.path)} changed after the undo. No file was changed.`);
      steps.push(...mine.map((change) => ({ store, path: change.path, from: change.before, to: change.after })));
    }
    await applySteps(steps);
  });
}

const told = 50;

/** Tells the agent which files are not as it left them. */
export function withUndone(prompt: string, { turns }: Undone) {
  const paths = [...new Set(turns.flatMap((turn) => turn.paths))];
  return ['<undone_changes>',
    'Since your last reply the person used Undo in Yokai. These files are as they were before you changed them, and those you created are deleted. Read them again before you rely on them, and do not make the same changes again unless asked.',
    ...paths.slice(0, told).map((name) => `- ${JSON.stringify(name)}`),
    ...(paths.length > told ? [`- and ${paths.length - told} more`] : []),
    '</undone_changes>', '', prompt].join('\n');
}
