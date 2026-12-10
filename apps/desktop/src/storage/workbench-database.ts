import { mkdir, open } from 'node:fs/promises';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { conversationSearchLimits, YokaiError } from '@yokai/workbench-contract';
import type { Actions } from '@yokai/workbench-contract';
import { parseStoredThreads, readLegacyThreads, storedThread } from '../agents/history';
import type { SavedAgentSession } from '../agents/history';
import { agentHistoryStorage, projectStorage } from '../config/constants';
import { readLegacyProjects, storedProject } from '../projects/project-store';
import type { StoredProject } from '../projects/project-store';

export const workbenchDatabaseName = 'workbench.sqlite';

const schema = `
  CREATE TABLE projects (id TEXT PRIMARY KEY, name TEXT NOT NULL, folders TEXT NOT NULL) STRICT;
  CREATE TABLE threads (
    id TEXT PRIMARY KEY, title TEXT NOT NULL,
    project_id TEXT REFERENCES projects(id) ON DELETE SET NULL,
    metadata TEXT NOT NULL, resume TEXT
  ) STRICT;
  CREATE INDEX threads_by_project ON threads(project_id);
  CREATE TABLE turns (
    thread_id TEXT NOT NULL REFERENCES threads(id) ON DELETE CASCADE,
    position INTEGER NOT NULL, data TEXT NOT NULL, PRIMARY KEY (thread_id, position)
  ) STRICT;
  CREATE VIRTUAL TABLE conversation_search USING fts5(thread_id UNINDEXED, title, transcript, tokenize = 'unicode61');
`;

type SearchResults = Actions['searchConversations']['result'];

export class WorkbenchDatabase {
  private database?: DatabaseSync;

  constructor(private readonly directory: string) {}

  async initialize() {
    await mkdir(this.directory, { recursive: true, mode: 0o700 });
    const filename = path.join(this.directory, workbenchDatabaseName);
    await (await open(filename, 'a', 0o600)).close();
    const database = new DatabaseSync(filename, { enableForeignKeyConstraints: true });
    this.database = database;
    try {
      const version = database.prepare('PRAGMA user_version').get()?.user_version;
      if (version === 1) return;
      if (version !== 0) throw new YokaiError('INVALID_OUTPUT', 'The workbench database version is unsupported.');
      const [projects, threads] = await Promise.all([
        readLegacyProjects(path.join(this.directory, projectStorage.legacyFilename)),
        readLegacyThreads(path.join(this.directory, agentHistoryStorage.legacyFilename)),
      ]);
      this.transaction(() => {
        database.exec(schema);
        for (const project of projects) this.addProject(project);
        this.writeThreads(threads);
        database.exec('PRAGMA user_version = 1');
      });
    } catch (error) {
      this.close();
      throw error;
    }
  }

  close() {
    this.database?.close();
    this.database = undefined;
  }

  listProjects(): StoredProject[] {
    return this.db.prepare('SELECT id, name, folders FROM projects ORDER BY rowid').all().map((row) =>
      storedProject.parse({ ...row, folders: JSON.parse(String(row.folders)) }));
  }

  addProject({ id, name, folders }: StoredProject) {
    this.db.prepare('INSERT INTO projects (id, name, folders) VALUES (?, ?, ?)').run(id, name, JSON.stringify(folders));
  }

  removeProject(id: string) {
    this.transaction(() => {
      this.db.prepare('UPDATE threads SET resume = NULL WHERE project_id = ?').run(id);
      this.db.prepare('DELETE FROM projects WHERE id = ?').run(id);
    });
  }

  loadThreads(): SavedAgentSession[] {
    const turns = this.db.prepare('SELECT data FROM turns WHERE thread_id = ? ORDER BY position');
    const rows = this.db.prepare('SELECT id, title, project_id, metadata, resume FROM threads ORDER BY rowid').all();
    return parseStoredThreads(rows.map(({ id, title, project_id, metadata, resume }) => ({
      ...JSON.parse(String(metadata)), id, title,
      projectId: project_id ?? undefined,
      resume: resume === null ? undefined : JSON.parse(String(resume)),
      turns: turns.all(String(id)).map(({ data }) => JSON.parse(String(data))),
    })));
  }

  saveThreads(sessions: readonly SavedAgentSession[]) {
    this.transaction(() => this.writeThreads(sessions));
  }

  searchConversations(query: string): SearchResults {
    const terms = query.match(/[\p{L}\p{N}\p{M}]+/gu)?.slice(0, 16);
    if (!terms?.length) return [];
    const match = terms.map((term) => '"' + term + '"*').join(' AND ');
    return this.db.prepare(`
      SELECT threads.id, threads.title, snippet(conversation_search, 2, '', '', '…', 14) AS snippet
      FROM conversation_search JOIN threads ON threads.id = conversation_search.thread_id
      WHERE conversation_search MATCH ? ORDER BY bm25(conversation_search, 0, 5, 1), threads.rowid DESC LIMIT ?
    `).all(match, conversationSearchLimits.results).map(({ id, title, snippet }) => ({
      id: String(id), title: String(title), snippet: String(snippet).slice(0, conversationSearchLimits.snippet),
    }));
  }

  private get db() {
    if (!this.database) throw new YokaiError('INTERNAL', 'The workbench database could not be opened.');
    return this.database;
  }

  private transaction(action: () => void) {
    const database = this.db;
    database.exec('BEGIN IMMEDIATE');
    try {
      action();
      database.exec('COMMIT');
    } catch (error) {
      if (database.isTransaction) database.exec('ROLLBACK');
      throw error;
    }
  }

  private writeThreads(sessions: readonly SavedAgentSession[]) {
    const existingProject = this.db.prepare('SELECT id FROM projects WHERE id = ?');
    const saveThread = this.db.prepare(`
      INSERT INTO threads (id, title, project_id, metadata, resume) VALUES (?, ?, ?, ?, ?)
      ON CONFLICT(id) DO UPDATE SET title = excluded.title, project_id = excluded.project_id,
        metadata = excluded.metadata, resume = excluded.resume
      WHERE threads.title IS NOT excluded.title OR threads.project_id IS NOT excluded.project_id
        OR threads.metadata IS NOT excluded.metadata OR threads.resume IS NOT excluded.resume
    `);
    const saveTurn = this.db.prepare(`
      INSERT INTO turns (thread_id, position, data) VALUES (?, ?, ?)
      ON CONFLICT(thread_id, position) DO UPDATE SET data = excluded.data WHERE turns.data IS NOT excluded.data
    `);
    const removeIndex = this.db.prepare('DELETE FROM conversation_search WHERE thread_id = ?');
    const addIndex = this.db.prepare('INSERT INTO conversation_search (thread_id, title, transcript) VALUES (?, ?, ?)');
    for (const session of sessions) {
      const { id, title, projectId, turns, resume, ...metadata } = storedThread(session);
      const storedProjectId = projectId && existingProject.get(projectId) ? projectId : null;
      const resumeJson = resume && (!projectId || storedProjectId) ? JSON.stringify(resume) : null;
      let changed = Number(saveThread.run(id, title, storedProjectId, JSON.stringify(metadata), resumeJson).changes);
      for (const [position, turn] of turns.entries()) changed += Number(saveTurn.run(id, position, JSON.stringify(turn)).changes);
      if (changed) {
        removeIndex.run(id);
        addIndex.run(id, title, turns.map(({ prompt, response }) => prompt + '\n' + response).join('\n'));
      }
    }
  }
}
