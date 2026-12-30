import { open } from 'node:fs/promises';
import { agentSessionSchema, isExternalAgent, isNativeAgent, projectFolderLimit, YokaiError } from '@yokai/workbench-contract';
import type { AgentSession, AgentToolCall, AgentTurn, AgentWork } from '@yokai/workbench-contract';
import { z } from 'zod';
import { agentHistoryStorage } from '../config/constants';
import type { WorkbenchDatabase } from '../storage/workbench-database';
import { nativeSummaryChars } from './native-thread';
import type { NativeContextSummary } from './native-thread';
import { externalSummaryChars } from './transcript-context';
import type { ExternalContextSummary } from './transcript-context';
import type { Worktree } from '../projects/worktree';

const storedSession = agentSessionSchema.omit({ queued: true, forkableTurnIds: true, models: true, commands: true, newAgentSession: true, handoff: true, historyOnly: true, canResume: true });
const checkedOut = z.strictObject({ branch: z.string().min(1).max(256).optional(), commit: z.string().regex(/^[0-9a-f]{40,64}$/) });
const resumeRecord = z.strictObject({
  sessionId: z.string().min(1).max(256),
  turnIds: z.record(z.uuid(), z.string().min(1).max(256)).optional(),
  roots: z.array(z.string().min(1).max(4096)).min(1).max(projectFolderLimit),
});
export type AgentResumeRecord = z.infer<typeof resumeRecord>;
export type SavedAgentSession = AgentSession & {
  resume?: AgentResumeRecord;
  standaloneRoot?: string;
  /** Where `worktree` is checked out, a repository at a time. The window is told only its branch. */
  worktreeFolders?: (Omit<Worktree, 'branch'> & { branch?: string })[];
  /** The project's folders as they were when the thread started. Editing the project leaves them as they are. */
  projectFolders?: string[];
  nativeSummary?: NativeContextSummary;
  externalSummary?: ExternalContextSummary;
};
const historyFile = z.discriminatedUnion('version', [
  z.strictObject({ version: z.literal(1), sessions: z.array(storedSession) }),
  z.strictObject({ version: z.literal(2), sessions: z.array(storedSession.extend({
    resume: resumeRecord.optional(), newAgentSession: z.literal(true).optional(), standaloneRoot: z.string().min(1).max(4096).optional(),
    // Threads saved while a worktree held one repository name it without the list.
    worktreeFolders: z.preprocess((value) => value && !Array.isArray(value) ? [value] : value,
      z.array(z.strictObject({ source: z.string().min(1).max(4096), checkout: z.string().min(1).max(4096),
        // Threads saved before a worktree could be finished have none of these.
        branch: z.string().min(1).max(256).optional(), base: checkedOut.optional(), removed: checkedOut.optional() })).min(1).max(projectFolderLimit).optional()),
    projectFolders: z.array(z.string().min(1).max(4096)).min(1).max(projectFolderLimit).optional(),
    nativeSummary: z.strictObject({ through: z.uuid(), text: z.string().min(1).max(nativeSummaryChars) }).optional(),
    externalSummary: z.strictObject({ through: z.uuid(), text: z.string().min(1).max(externalSummaryChars) }).optional(),
  })) }),
]).refine(({ sessions }) => new Set(sessions.map(({ id }) => id)).size === sessions.length &&
  sessions.every(({ turns }) => new Set(turns.map(({ id }) => id)).size === turns.length));

export function parseStoredThreads(sessions: unknown): SavedAgentSession[] {
  return historyFile.parse({ version: 2, sessions }).sessions;
}

export function interruptTurn(turn: AgentTurn): AgentTurn {
  const asking = turn.questions?.some(({ status }) => status === 'pending');
  if (turn.status !== 'running' && turn.approval?.status !== 'pending' && !asking) return turn;
  return {
    ...turn,
    status: turn.status === 'running' ? 'interrupted' : turn.status,
    approval: turn.approval?.status === 'pending' ? { ...turn.approval, status: 'expired' } : turn.approval,
    questions: turn.questions?.map((request) => request.status === 'pending' ? { ...request, status: 'expired' } : request),
  };
}

/** Work whose agent is gone cannot be running or stopped; what it reported stays. */
export function settleWork(work?: AgentWork[]): AgentWork[] | undefined {
  return work?.length ? work.map((item) => item.status === 'running' || item.status === 'paused' || item.status === 'stopping'
    ? { ...item, status: 'disconnected', canStop: false } : item) : undefined;
}

/** Coalesces immutable session snapshots and writes one atomic checkpoint at a time. */
export class AgentHistory {
  private writable = false;
  private pending?: SavedAgentSession[];
  private timer?: ReturnType<typeof setTimeout>;

  constructor(private readonly storage: WorkbenchDatabase, private readonly report: (message?: string) => void) {}

  load(): SavedAgentSession[] {
    try {
      const saved = this.storage.loadThreads();
      this.writable = true;
      return saved.map((session) => ({
        ...session,
        ...(isExternalAgent(session.provider) ? { historyOnly: true } : {}),
        work: settleWork(session.work),
        turns: session.turns.map(interruptTurn),
      }));
    } catch {
      this.writable = false;
      this.report('Saved workbench data could not be opened. Existing files are preserved. New threads will be kept for this launch only.');
      return [];
    }
  }

  checkpoint(sessions: SavedAgentSession[]) {
    if (!this.writable) return;
    this.pending = sessions;
    this.timer ??= setTimeout(() => { void this.flush(); }, agentHistoryStorage.checkpointMs);
  }

  remove(sessionId: string) {
    if (!this.writable) return;
    try {
      this.storage.deleteThread(sessionId);
    } catch {
      throw new YokaiError('INTERNAL', 'Could not delete the saved thread.');
    }
    this.pending = this.pending?.filter(({ id }) => id !== sessionId);
  }

  flush() {
    clearTimeout(this.timer);
    this.timer = undefined;
    if (!this.pending || !this.writable) return;
    const sessions = this.pending;
    try {
      this.storage.saveThreads(sessions);
      this.pending = undefined;
      this.report();
    } catch {
      this.report('Thread history could not be saved. Yokai will retry after another change or on exit.');
    }
  }
}

/** What an approval asked for stays in memory. */
const unsaved = { details: undefined, view: undefined, allowsEdits: undefined };

/** Keeps the chain: which tools ran, on what, how they ended, and their input and output. A call still running is saved as unconfirmed. */
function storedCalls(calls?: AgentToolCall[]) {
  return calls?.length ? calls.map((call): AgentToolCall => {
    return { ...call, status: call.status === 'pending' || call.status === 'in_progress' ? 'unconfirmed' as const : call.status };
  }) : undefined;
}

export function storedThread({ id, title, provider, projectId, model, access, turns, work, undone, resume, newAgentSession, standaloneRoot, filesPane,
  nativeSummary, externalSummary, contextLimitReached, usage, pinned, archived, unread, movedTo, requests, worktree, worktreeFolders, projectFolders }: SavedAgentSession): SavedAgentSession {
  const savedTurns = turns.map((turn) => ({
    ...turn, canSteer: undefined, toolCalls: storedCalls(turn.toolCalls),
    attachments: turn.attachments?.map(({ kind, name, size, terminal }) => ({ kind, name, size, ...(terminal && { terminal }) })),
    approval: turn.approval && { ...turn.approval, ...unsaved },
    earlierApprovals: turn.earlierApprovals?.map((approval) => ({ ...approval, ...unsaved })),
  }));
  return {
    id, title, provider, projectId, model, resume, filesPane,
    // Without these a restart would run the thread in the project's own checkout.
    worktree, worktreeFolders, projectFolders: projectId ? projectFolders : undefined,
    // Full access does not outlive the run of the app it was chosen in.
    access: access === 'full' ? undefined : access,
    contextLimitReached, usage, pinned, archived, unread, movedTo, requests, undone, work: settleWork(work),
    nativeSummary: isNativeAgent(provider) ? nativeSummary : undefined,
    externalSummary: isExternalAgent(provider) ? externalSummary : undefined,
    standaloneRoot: !projectId && (isExternalAgent(provider) || filesPane || savedTurns.some(({ toolCalls }) => toolCalls?.length)) ? standaloneRoot : undefined,
    newAgentSession: isNativeAgent(provider) ? newAgentSession : undefined,
    turns: savedTurns,
  };
}

export async function readLegacyThreads(filename: string): Promise<SavedAgentSession[]> {
  const file = await open(filename, 'r').catch((error: unknown) => {
    if (error instanceof Error && 'code' in error && error.code === 'ENOENT') return undefined;
    throw error;
  });
  if (!file) return [];
  try {
    const { size } = await file.stat();
    if (size > agentHistoryStorage.fileBytes) throw new Error('Thread history exceeds its limit.');
    const bytes = Buffer.alloc(size + 1);
    let length = 0;
    while (length < bytes.length) {
      const { bytesRead } = await file.read(bytes, length, bytes.length - length, length);
      if (!bytesRead) break;
      length += bytesRead;
    }
    if (length > size) throw new Error('Thread history changed during the read.');
    return historyFile.parse(JSON.parse(bytes.toString('utf8', 0, length))).sessions;
  } finally {
    await file.close();
  }
}
