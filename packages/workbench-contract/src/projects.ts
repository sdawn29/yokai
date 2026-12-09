import { z } from 'zod';

export const projectLimit = 64;
export const projectFolderLimit = 16;
export const projectNameLimit = 120;
export const projectId = z.uuid();
export const projectFolderId = z.uuid();
export const projectName = z.string().trim().min(1).max(projectNameLimit);
const folderSummary = z.strictObject({
  id: projectFolderId,
  name: z.string().min(1).max(projectNameLimit),
  parent: z.string().max(projectNameLimit),
});
const projectSummary = z.strictObject({
  id: projectId,
  name: projectName,
  folders: z.array(folderSummary).min(1).max(projectFolderLimit),
});

export type Project = z.infer<typeof projectSummary>;
export type ProjectFolder = z.infer<typeof folderSummary>;

const folderIds = z.array(projectFolderId).max(projectFolderLimit)
  .refine((ids) => new Set(ids).size === ids.length);

export const projectActions = {
  listProjects: { args: z.undefined(), result: z.array(projectSummary).max(projectLimit) },
  pickProjectFolders: {
    args: z.strictObject({ retainedIds: folderIds }),
    result: z.array(folderSummary).max(projectFolderLimit).nullable(),
  },
  addProject: {
    args: z.strictObject({ name: projectName, folderIds: folderIds.refine((ids) => ids.length > 0) }),
    result: projectSummary,
  },
  removeProject: { args: z.strictObject({ id: projectId }), result: z.null() },
};
