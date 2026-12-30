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
export const environmentLimits = { setup: 8000, files: 32, file: 512, actions: 16, actionName: 60, command: 2000 } as const;
/** A file inside a project folder, by its path from there. */
const environmentFile = z.string().trim().min(1).max(environmentLimits.file).refine((file) => {
  const parts = file.split(/[\\/]/);
  return !/^[\\/~]|^[a-z]:|\p{Cc}/iu.test(file) && !parts.includes('..') && !parts.some((part) => part.toLowerCase() === '.git');
}, 'Use files inside the project folder, such as .env');
/** What a new worktree is given, and the commands offered in a project's threads. */
export const projectEnvironment = z.strictObject({
  /** Run in the primary folder of each new worktree, before its agent starts. */
  setup: z.string().trim().min(1).max(environmentLimits.setup).optional(),
  /** Copied from each folder that has them, as Git leaves ignored files behind. */
  files: z.array(environmentFile).min(1).max(environmentLimits.files, `Copy up to ${environmentLimits.files} files`).optional(),
  /** Starts the project, once for each folder threads work in. */
  devServer: z.string().trim().min(1).max(environmentLimits.command).optional(),
  actions: z.array(z.strictObject({
    name: z.string().trim().min(1).max(environmentLimits.actionName),
    command: z.string().trim().min(1).max(environmentLimits.command),
  })).min(1).max(environmentLimits.actions).optional(),
});
export type ProjectEnvironment = z.infer<typeof projectEnvironment>;
const projectSummary = z.strictObject({
  id: projectId,
  name: projectName,
  folders: z.array(projectFolderSummary).min(1).max(projectFolderLimit),
  environment: projectEnvironment.optional(),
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
    args: z.strictObject({ name: projectName, folderIds: folderIds.refine((ids) => ids.length > 0), environment: projectEnvironment.optional() }),
    result: projectSummary,
  },
  /** Folders are ones it has, by ID, and ones just picked. The first is where new threads start. An empty environment clears it. */
  updateProject: {
    args: z.strictObject({ id: projectId, folderIds: folderIds.refine((ids) => ids.length > 0).optional(), environment: projectEnvironment.optional() })
      .refine(({ folderIds, environment }) => folderIds || environment),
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
