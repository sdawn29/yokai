import { randomUUID } from 'node:crypto';
import { mkdir, open, realpath, rename, rm, stat, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { projectFolderId, projectFolderLimit, projectId, projectLimit, projectName, projectNameLimit, YokaiError } from '@yokai/workbench-contract';
import type { Project, ProjectFolder } from '@yokai/workbench-contract';
import { z } from 'zod';
import { projectStorage } from '../config/constants';

const storedRoot = z.string().min(1).max(projectStorage.pathLength).refine(path.isAbsolute);
const storedFolder = z.strictObject({ id: projectFolderId, root: storedRoot });
const storedProject = z.strictObject({
  id: projectId, name: projectName,
  folders: z.array(storedFolder).min(1).max(projectFolderLimit),
});
const projectFile = z.discriminatedUnion('version', [
  z.strictObject({
    version: z.literal(1),
    projects: z.array(z.strictObject({ id: projectId, root: storedRoot })).max(projectLimit),
  }),
  z.strictObject({ version: z.literal(2), projects: z.array(storedProject).max(projectLimit) }),
]);
type StoredProject = z.infer<typeof storedProject>;
export type StoredFolder = z.infer<typeof storedFolder>;

export function describeFolder({ id, root }: StoredFolder): ProjectFolder {
  return {
    id,
    name: (path.basename(root) || root).slice(0, projectNameLimit),
    parent: path.basename(path.dirname(root)).slice(0, projectNameLimit),
  };
}

function describeProject({ id, name, folders }: StoredProject): Project {
  return { id, name, folders: folders.map(describeFolder) };
}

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

  constructor(private readonly filename: string) {}

  async list() {
    await this.pending;
    return (await this.read()).map(describeProject);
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

  add(name: string, folderIds: string[]) {
    return this.write(async () => {
      const folders = this.selectedFolders(folderIds);
      await Promise.all(folders.map((folder) => this.checkFolder(folder)));
      const projects = await this.read();
      if (projects.length >= projectLimit) throw new YokaiError('BUSY', 'The project limit has been reached.');
      const project = { id: randomUUID(), name, folders };
      await this.save([...projects, project]);
      this.draft.clear();
      return describeProject(project);
    });
  }

  clearDraft() {
    // Serialize with picker and save operations so a closed window cannot leave staged paths behind.
    return this.write(async () => { this.draft.clear(); });
  }

  remove(id: string) {
    return this.write(async () => {
      const projects = await this.read();
      const remaining = projects.filter((project) => project.id !== id);
      if (remaining.length !== projects.length) await this.save(remaining);
    });
  }

  workspaces(id: string) {
    return this.withSourceFolders(id, (folders) => Promise.all(folders.map((folder) => this.checkFolder(folder))));
  }

  withSourceFolders<T>(id: string, inspect: (folders: readonly StoredFolder[]) => Promise<T>) {
    return this.write(async () => {
      const project = (await this.read()).find((item) => item.id === id);
      if (!project) throw new YokaiError('NOT_FOUND', 'This project is unavailable.');
      return inspect(project.folders);
    });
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

  private async read(): Promise<StoredProject[]> {
    const file = await open(this.filename, 'r').catch((error: unknown) => {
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

  private async save(projects: StoredProject[]) {
    const temp = this.filename + '.' + randomUUID() + '.tmp';
    const text = JSON.stringify({ version: 2, projects });
    if (Buffer.byteLength(text) > projectStorage.fileBytes) throw new YokaiError('BUSY', 'The project storage limit has been reached.');
    try {
      await mkdir(path.dirname(this.filename), { recursive: true });
      await writeFile(temp, text, { flag: 'wx', mode: 0o600, flush: true });
      await rename(temp, this.filename);
    } catch {
      throw new YokaiError('INTERNAL', 'Could not save projects.');
    } finally {
      await rm(temp, { force: true }).catch(() => {});
    }
  }
}
