import { randomUUID } from 'node:crypto';
import { mkdir, open, rename, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { agentLimits, agentSessionSchema, isExternalAgent, isNativeAgent, projectFolderLimit } from '@yokai/workbench-contract';
import type { AgentSession, AgentTurn } from '@yokai/workbench-contract';
import { z } from 'zod';
import { agentHistoryStorage } from '../config/constants';

const storedSession = agentSessionSchema.omit({ models: true, newAgentSession: true, historyOnly: true, canResume: true });
const resumeRecord = z.strictObject({
  sessionId: z.string().min(1).max(256),
  roots: z.array(z.string().min(1).max(4096)).min(1).max(projectFolderLimit),
});
export type AgentResumeRecord = z.infer<typeof resumeRecord>;
export type SavedAgentSession = AgentSession & { resume?: AgentResumeRecord };
const historyFile = z.discriminatedUnion('version', [
  z.strictObject({ version: z.literal(1), sessions: z.array(storedSession).max(agentLimits.sessions) }),
  z.strictObject({ version: z.literal(2), sessions: z.array(storedSession.extend({ resume: resumeRecord.optional(), newAgentSession: z.literal(true).optional() })).max(agentLimits.sessions) }),
]).refine(({ sessions }) => new Set(sessions.map(({ id }) => id)).size === sessions.length &&
  sessions.every(({ turns }) => new Set(turns.map(({ id }) => id)).size === turns.length));

export function interruptTurn(turn: AgentTurn): AgentTurn {
  if (turn.status !== 'running' && turn.approval?.status !== 'pending') return turn;
  return {
    ...turn,
    status: turn.status === 'running' ? 'interrupted' : turn.status,
    approval: turn.approval?.status === 'pending' ? { ...turn.approval, status: 'expired' } : turn.approval,
  };
}

/** Coalesces immutable session snapshots and writes one atomic checkpoint at a time. */
export class AgentHistory {
  private writable = false;
  private pending?: SavedAgentSession[];
  private timer?: ReturnType<typeof setTimeout>;
  private writing?: Promise<void>;

  constructor(private readonly filename: string, private readonly report: (message?: string) => void) {}

  async load(): Promise<SavedAgentSession[]> {
    try {
      const file = await open(this.filename, 'r').catch((error: unknown) => {
        if (error instanceof Error && 'code' in error && error.code === 'ENOENT') return undefined;
        throw error;
      });
      if (!file) {
        this.writable = true;
        return [];
      }
      try {
        const { size } = await file.stat();
        if (size > agentHistoryStorage.fileBytes) throw new Error('Thread history exceeds its limit.');
        const bytes = Buffer.alloc(size + 1);
        let length = 0;
        while (length < bytes.length) {
          const { bytesRead } = await file.read(bytes, length, bytes.length - length, length);
          if (bytesRead === 0) break;
          length += bytesRead;
        }
        if (length > size) throw new Error('Thread history changed during the read.');
        const { sessions } = historyFile.parse(JSON.parse(bytes.toString('utf8', 0, length)));
        this.writable = true;
        return sessions.map((session) => ({
          ...session,
          ...(isExternalAgent(session.provider) ? { historyOnly: true } : {}),
          turns: session.turns.map(interruptTurn),
        }));
      } finally {
        await file.close();
      }
    } catch {
      this.writable = false;
      this.report('Saved thread history could not be read. The existing file is preserved. New threads will be kept for this launch only.');
      return [];
    }
  }

  checkpoint(sessions: SavedAgentSession[]) {
    if (!this.writable) return;
    this.pending = sessions;
    this.timer ??= setTimeout(() => { void this.flush(); }, agentHistoryStorage.checkpointMs);
  }

  async flush() {
    clearTimeout(this.timer);
    this.timer = undefined;
    while (this.writing) await this.writing;
    if (!this.pending || !this.writable) return;
    const sessions = this.pending;
    this.pending = undefined;
    const write = this.save(sessions).then(() => this.report(), () => {
      this.report('Thread history could not be saved. Yokai will retry after another change or on exit.');
      this.pending ??= sessions;
    });
    this.writing = write;
    try {
      await write;
    } finally {
      this.writing = undefined;
    }
  }

  private async save(sessions: SavedAgentSession[]) {
    const stored = sessions.map(({ id, title, provider, projectId, model, turns, resume, newAgentSession }) => ({
      id, title, provider, projectId, model, resume,
      newAgentSession: isNativeAgent(provider) ? newAgentSession : undefined,
      turns: turns.map((turn) => turn.approval ? { ...turn, approval: { ...turn.approval, details: undefined } } : turn),
    }));
    const contents = JSON.stringify({ version: 2, sessions: stored });
    if (Buffer.byteLength(contents) > agentHistoryStorage.fileBytes) throw new Error('Thread history exceeds its limit.');
    const temporary = `${this.filename}.${randomUUID()}.tmp`;
    try {
      await mkdir(path.dirname(this.filename), { recursive: true });
      await writeFile(temporary, contents, { flag: 'wx', mode: 0o600, flush: true });
      await rename(temporary, this.filename);
    } finally {
      await rm(temporary, { force: true }).catch(() => {});
    }
  }
}
