/** This Mac's projects with the origin of each one's first folder. */
import type { ProjectRemote } from '@yokai/workbench-contract';
import { originUrl } from '../projects/project-remote';
import { projects } from './runtime';

export async function projectRemotes(): Promise<ProjectRemote[]> {
  return Promise.all((await projects.list()).map(async ({ id, name }) => {
    const url = await projects.withSourceFolders(id, async ([folder]) => folder && originUrl(folder.root)).catch(() => undefined);
    return { projectId: id, name, ...(url && { url }) };
  }));
}
