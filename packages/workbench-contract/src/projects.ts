import { z } from 'zod';

export const projectLimit = 64;
export const projectFolderLimit = 16;
export const projectNameLimit = 120;
export const projectSkillLimits = { entries: 64, fileBytes: 16 * 1024 } as const;
export const projectId = z.uuid();
export const projectFolderId = z.uuid();
export const projectName = z.string().trim().min(1).max(projectNameLimit);
export const projectFolderSummary = z.strictObject({
  id: projectFolderId,
  name: z.string().min(1).max(projectNameLimit),
  parent: z.string().max(projectNameLimit),
});
const projectSummary = z.strictObject({
  id: projectId,
  name: projectName,
  folders: z.array(projectFolderSummary).min(1).max(projectFolderLimit),
});

export type Project = z.infer<typeof projectSummary>;
export type ProjectFolder = z.infer<typeof projectFolderSummary>;

export const projectSkillName = z.string().max(64).regex(/^[a-z0-9]+(?:-[a-z0-9]+)*(?![\s\S])/);
const skillSummary = z.strictObject({ folder: projectFolderSummary, name: projectSkillName });
export type ProjectSkill = z.infer<typeof skillSummary>;

const folderIds = z.array(projectFolderId).max(projectFolderLimit)
  .refine((ids) => new Set(ids).size === ids.length);

export const projectActions = {
  listProjects: { args: z.undefined(), result: z.array(projectSummary).max(projectLimit) },
  pickProjectFolders: {
    args: z.strictObject({ retainedIds: folderIds }),
    result: z.array(projectFolderSummary).max(projectFolderLimit).nullable(),
  },
  addProject: {
    args: z.strictObject({ name: projectName, folderIds: folderIds.refine((ids) => ids.length > 0) }),
    result: projectSummary,
  },
  /** Folders it has, by ID, and ones just picked. The first is where new threads start. */
  updateProject: {
    args: z.strictObject({ id: projectId, folderIds: folderIds.refine((ids) => ids.length > 0) }),
    result: projectSummary,
  },
  removeProject: { args: z.strictObject({ id: projectId }), result: z.null() },
  listProjectSkills: {
    args: z.strictObject({ projectId, requestId: z.uuid() }),
    result: z.strictObject({ skills: z.array(skillSummary).max(projectSkillLimits.entries), limited: z.boolean() }),
  },
  readProjectSkill: {
    args: z.strictObject({ projectId, folderId: projectFolderId, name: projectSkillName, requestId: z.uuid() }),
    result: z.string().min(1).max(projectSkillLimits.fileBytes),
  },
};
