import { randomUUID } from 'node:crypto';
import { open, realpath, stat } from 'node:fs/promises';
import path from 'node:path';
import { projectEnvironment, projectFolderId, projectFolderLimit, projectId, projectLimit, projectName, projectNameLimit, YokaiError } from '@yokai/workbench-contract';
import type { Project, ProjectEnvironment, ProjectFolder } from '@yokai/workbench-contract';
import { z } from 'zod';
import { projectStorage } from '../config/constants';
import type { WorkbenchDatabase } from '../storage/workbench-database';

const storedRoot = z.string().min(1).max(projectStorage.pathLength).refine(path.isAbsolute);
const storedFolder = z.strictObject({ id: projectFolderId, root: storedRoot });
export const storedProject = z.strictObject({
  id: projectId, name: projectName,
  folders: z.array(storedFolder).min(1).max(projectFolderLimit),
  environment: projectEnvironment.optional(),
});
const projectFile = z.discriminatedUnion('version', [
  z.strictObject({
    version: z.literal(1),
    projects: z.array(z.strictObject({ id: projectId, root: storedRoot })).max(projectLimit),
  }),
  z.strictObject({ version: z.literal(2), projects: z.array(storedProject).max(projectLimit) }),
]);
export type StoredProject = z.infer<typeof storedProject>;
export type StoredFolder = z.infer<typeof storedFolder>;

export function describeFolder({ id, root }: StoredFolder): ProjectFolder {
  return {
    id,
    name: (path.basename(root) || root).slice(0, projectNameLimit),
    parent: path.basename(path.dirname(root)).slice(0, projectNameLimit),
  };
}

function describeProject({ folders, ...project }: StoredProject): Project {
  return { ...project, folders: folders.map(describeFolder) };
}

/** Nothing to keep is kept as nothing. */
const kept = (environment?: ProjectEnvironment) => environment && Object.values(environment).some((part) => part !== undefined) ? environment : undefined;

async function directory(folder: string) {
  try {
    const root = await realpath(folder);
    if ((await stat(root)).isDirectory()) return root;
  } catch {
    // A registered folder can disappear or become inaccessible between launches.
  }
  throw new YokaiError('NOT_FOUND', 'The project folder is unavailable.');
}

/** Stores folder references in the app profile. Project contents are outside this store. */
export class ProjectStore {
  private pending = Promise.resolve();
  private draft = new Map<string, StoredFolder>();

  constructor(private readonly storage: WorkbenchDatabase) {}

  async list() {
    await this.pending;
    return this.storage.listProjects().map(describeProject);
  }

  /** Only native picker results can create folder IDs. Each successful pick replaces the bounded draft. */
  stage(folders: string[], retainedIds: string[]) {
    return this.write(async () => {
      if (folders.length > projectFolderLimit) this.folderLimitReached();
      const selected = this.selectedFolders(retainedIds);
      const byPath = new Map(selected.map((folder) => [folder.root, folder]));
      for (const folder of folders) {
        const root = await directory(folder);
        if (root.length > projectStorage.pathLength) throw new YokaiError('INVALID_INPUT', 'The project folder path is too long.');
        if (!byPath.has(root)) {
          if (byPath.size >= projectFolderLimit) this.folderLimitReached();
          byPath.set(root, { id: randomUUID(), root });
        }
      }
      const draft = [...byPath.values()];
      this.draft = new Map(draft.map((folder) => [folder.id, folder]));
      return draft.map(describeFolder);
    });
  }

  add(name: string, folderIds: string[], environment?: ProjectEnvironment) {
    return this.write(async () => {
      const folders = this.selectedFolders(folderIds);
      await Promise.all(folders.map((folder) => this.checkFolder(folder)));
      if (this.storage.listProjects().length >= projectLimit) throw new YokaiError('BUSY', 'The project limit has been reached.');
      const project = { id: randomUUID(), name, folders, ...(kept(environment) && { environment }) };
      this.storage.addProject(project);
      this.draft.clear();
      return describeProject(project);
    });
  }

  clearDraft() {
    // Serialize with picker and save operations so a closed window cannot leave staged paths behind.
    return this.write(async () => { this.draft.clear(); });
  }

  /** Replaces a project's folders with ones it already has or the picker just chose. */
  update(id: string, folderIds: string[], before: (roots: readonly string[]) => void) {
    return this.write(async () => {
      const project = this.find(id);
      const current = new Map(project.folders.map((folder) => [folder.id, folder]));
      const byPath = new Map<string, StoredFolder>();
      for (const folderId of folderIds) {
        const folder = current.get(folderId) ?? this.selectedFolders([folderId])[0]!;
        // A folder picked again is the one the project already has.
        if (!current.has(folderId)) await this.checkFolder(folder);
        const same = project.folders.find(({ root }) => root === folder.root);
        byPath.set(folder.root, same ?? folder);
      }
      if (!byPath.size) throw new YokaiError('INVALID_INPUT', 'A project needs a folder.');
      const next = { ...project, folders: [...byPath.values()] };
      before(project.folders.map(({ root }) => root));
      this.storage.updateProject(next);
      this.draft.clear();
      return describeProject(next);
    });
  }

  /** Replaces what new worktrees get and the actions of the project's threads. */
  setEnvironment(id: string, environment: ProjectEnvironment) {
    return this.write(async () => {
      const next = { ...this.find(id), environment: kept(environment) };
      this.storage.updateProject(next);
      return describeProject(next);
    });
  }

  environment(id: string) {
    return this.write(async () => this.find(id).environment);
  }

  /** The folders a thread started with, each still where it was. */
  check(roots: readonly string[]) {
    return Promise.all(roots.map((root) => this.checkFolder({ id: '', root })));
  }

  remove(id: string) {
    return this.write(async () => {
      this.storage.removeProject(id);
    });
  }

  workspaces(id: string) {
    return this.withSourceFolders(id, (folders) => Promise.all(folders.map((folder) => this.checkFolder(folder))));
  }

  withSourceFolders<T>(id: string, inspect: (folders: readonly StoredFolder[]) => Promise<T>) {
    return this.write(async () => {
      const project = this.find(id);
      return inspect(project.folders);
    });
  }

  private find(id: string) {
    const project = this.storage.listProjects().find((item) => item.id === id);
    if (!project) throw new YokaiError('NOT_FOUND', 'This project is unavailable.');
    return project;
  }

  private selectedFolders(ids: string[]) {
    return ids.map((id) => {
      const folder = this.draft.get(id);
      if (!folder) throw new YokaiError('NOT_FOUND', 'A source folder selection expired. Select the folder again.');
      return folder;
    });
  }

  private folderLimitReached(): never {
    throw new YokaiError('INVALID_INPUT', `Select up to ${projectFolderLimit} source folders per project.`);
  }

  private async checkFolder(folder: StoredFolder) {
    const root = await directory(folder.root);
    if (root !== folder.root) throw new YokaiError('FORBIDDEN', 'The source folder moved. Select its current location.');
    return root;
  }

  private write<T>(action: () => Promise<T>) {
    const queued = this.pending.then(action);
    this.pending = queued.then(() => {}, () => {});
    return queued;
  }
}

export async function readLegacyProjects(filename: string): Promise<StoredProject[]> {
  const file = await open(filename, 'r').catch((error: unknown) => {
    if (error instanceof Error && 'code' in error && error.code === 'ENOENT') return undefined;
    throw new YokaiError('INTERNAL', 'Could not open the saved projects.');
  });
  if (!file) return [];
  try {
    const bytes = Buffer.alloc(projectStorage.fileBytes + 1);
    let length = 0;
    while (length < bytes.length) {
      const { bytesRead } = await file.read(bytes, length, bytes.length - length, length);
      if (bytesRead === 0) break;
      length += bytesRead;
    }
    if (length > projectStorage.fileBytes) throw new Error('Project file exceeds size limit');
    const decoded: unknown = JSON.parse(bytes.toString('utf8', 0, length));
    const saved = projectFile.parse(decoded);
    const projects = saved.version === 2 ? saved.projects : saved.projects.map(({ id, root }) => {
      const folder = { id, root };
      const name = describeFolder(folder).name.trim() || 'Local project';
      return { id, name, folders: [folder] };
    });
    if (new Set(projects.map(({ id }) => id)).size !== projects.length ||
        projects.some(({ folders }) => new Set(folders.map(({ id }) => id)).size !== folders.length ||
          new Set(folders.map(({ root }) => root)).size !== folders.length)) throw new Error('Duplicate projects or folders');
    return projects;
  } catch {
    throw new YokaiError('INVALID_OUTPUT', 'Saved projects could not be read.');
  } finally {
    await file.close();
  }
}
