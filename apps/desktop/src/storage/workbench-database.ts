import { mkdir, open } from 'node:fs/promises';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { conversationSearchLimits, YokaiError } from '@yokai/workbench-contract';
import type { Actions, ExternalAgentProvider } from '@yokai/workbench-contract';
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
  /** Snapshots already on disk. They are immutable, so seeing one again means nothing changed. */
  private readonly written = new WeakSet<SavedAgentSession>();

  constructor(private readonly directory: string) {}

  async initialize() {
    await mkdir(this.directory, { recursive: true, mode: 0o700 });
    const filename = path.join(this.directory, workbenchDatabaseName);
    await (await open(filename, 'a', 0o600)).close();
    const database = new DatabaseSync(filename, { enableForeignKeyConstraints: true });
    this.database = database;
    try {
      const version = database.prepare('PRAGMA user_version').get()?.user_version;
      if (version === 2) return this.addEnvironments(database);
      if (version !== 0 && version !== 1) throw new YokaiError('INVALID_OUTPUT', 'The workbench database version is unsupported.');
      const legacy = version === 0 ? await Promise.all([
        readLegacyProjects(path.join(this.directory, projectStorage.legacyFilename)),
        readLegacyThreads(path.join(this.directory, agentHistoryStorage.legacyFilename)),
      ]) : undefined;
      this.transaction(() => {
        if (legacy) {
          database.exec(schema);
          this.addEnvironments(database);
          for (const project of legacy[0]) this.addProject(project);
          this.writeThreads(legacy[1]);
        }
        database.exec(`
          CREATE TABLE agent_model_catalogs (
            provider TEXT NOT NULL, scope TEXT NOT NULL, executable TEXT NOT NULL, data TEXT NOT NULL,
            PRIMARY KEY (provider, scope)
          ) STRICT;
          PRAGMA user_version = 2;
        `);
        this.addEnvironments(database);
      });
    } catch (error) {
      this.close();
      throw error;
    }
  }

  /** An earlier Yokai reads its own columns by name, so it still opens a database with this one. */
  private addEnvironments(database: DatabaseSync) {
    if (database.prepare('PRAGMA table_info(projects)').all().some(({ name }) => name === 'environment')) return;
    database.exec('ALTER TABLE projects ADD COLUMN environment TEXT');
  }

  close() {
    this.database?.close();
    this.database = undefined;
  }

  listProjects(): StoredProject[] {
    return this.db.prepare('SELECT id, name, folders, environment FROM projects ORDER BY rowid').all().map(({ environment, ...row }) =>
      storedProject.parse({ ...row, folders: JSON.parse(String(row.folders)), ...(environment !== null && { environment: JSON.parse(String(environment)) }) }));
  }

  addProject({ id, name, folders, environment }: StoredProject) {
    this.db.prepare('INSERT INTO projects (id, name, folders, environment) VALUES (?, ?, ?, ?)')
      .run(id, name, JSON.stringify(folders), environment ? JSON.stringify(environment) : null);
  }

  updateProject({ id, name, folders, environment }: StoredProject) {
    this.db.prepare('UPDATE projects SET name = ?, folders = ?, environment = ? WHERE id = ?')
      .run(name, JSON.stringify(folders), environment ? JSON.stringify(environment) : null, id);
  }

  removeProject(id: string) {
    this.transaction(() => {
      this.db.prepare(`
        UPDATE threads SET resume = NULL, metadata = CASE
          WHEN json_type(metadata, '$.filesPane.open') IS NOT NULL OR json_type(metadata, '$.filesPane.tab') IS NOT NULL
            OR json_type(metadata, '$.filesPane.tabs') IS NOT NULL OR json_type(metadata, '$.filesPane.width') IS NOT NULL
          THEN json_remove(json_set(metadata, '$.filesPane.expanded', json('[]')),
            '$.filesPane.file', '$.filesPane.tabFiles', '$.filesPane.treeScroll', '$.filesPane.treeWidthPercent')
          ELSE json_remove(metadata, '$.filesPane')
        END WHERE project_id = ?
      `).run(id);
      this.db.prepare('DELETE FROM agent_model_catalogs WHERE scope = ?').run(id);
      this.db.prepare('DELETE FROM projects WHERE id = ?').run(id);
    });
  }

  readModelCatalog(provider: ExternalAgentProvider, executable: string, projectId?: string): unknown {
    const row = this.database?.prepare('SELECT data FROM agent_model_catalogs WHERE provider = ? AND scope = ? AND executable = ?')
      .get(provider, projectId ?? '', executable);
    return typeof row?.data === 'string' ? JSON.parse(row.data) : undefined;
  }

  saveModelCatalog(provider: ExternalAgentProvider, executable: string, data: unknown, projectId?: string) {
    this.database?.prepare(`
      INSERT INTO agent_model_catalogs (provider, scope, executable, data)
      SELECT ?, ?, ?, ? WHERE ? IS NULL OR EXISTS (SELECT 1 FROM projects WHERE id = ?)
      ON CONFLICT(provider, scope) DO UPDATE SET executable = excluded.executable, data = excluded.data
    `).run(provider, projectId ?? '', executable, JSON.stringify(data), projectId ?? null, projectId ?? null);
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
    const changed = sessions.filter((session) => !this.written.has(session));
    if (!changed.length) return;
    this.transaction(() => this.writeThreads(changed));
    // Only after the commit, so a failed save is tried again.
    for (const session of changed) this.written.add(session);
  }

  deleteThread(id: string) {
    this.transaction(() => {
      this.db.prepare('DELETE FROM conversation_search WHERE thread_id = ?').run(id);
      this.db.prepare('DELETE FROM threads WHERE id = ?').run(id);
    });
  }

  /** `within` keeps to one project and leaves out the thread that asks, before the results are limited. */
  searchConversations(query: string, within?: { projectId: string; except: string }): SearchResults {
    const terms = query.match(/[\p{L}\p{N}\p{M}]+/gu)?.slice(0, 16);
    if (!terms?.length) return [];
    const match = terms.map((term) => '"' + term + '"*').join(' AND ');
    // Rank first. A snippet reads the whole transcript, so only the results shown get one.
    return this.db.prepare(`
      WITH best AS MATERIALIZED (
        SELECT conversation_search.rowid AS entry, threads.id AS id, threads.title AS title,
          bm25(conversation_search, 0, 5, 1) AS score, threads.rowid AS age
        FROM conversation_search JOIN threads ON threads.id = conversation_search.thread_id
        WHERE conversation_search MATCH ?1 AND (?3 IS NULL OR threads.project_id = ?3 AND threads.id <> ?4) ORDER BY score, age DESC LIMIT ?2
      )
      SELECT best.id, best.title, snippet(conversation_search, 2, '', '', '…', 14) AS snippet
      FROM best JOIN conversation_search ON conversation_search.rowid = best.entry
      WHERE conversation_search MATCH ?1 ORDER BY best.score, best.age DESC
    `).all(match, conversationSearchLimits.results, within?.projectId ?? null, within?.except ?? null).map(({ id, title, snippet }) => ({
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
