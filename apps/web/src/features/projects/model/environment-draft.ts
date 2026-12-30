import { projectEnvironment } from '@yokai/workbench-contract';
import type { ProjectEnvironment } from '@yokai/workbench-contract';

export interface DraftAction { id: number; name: string; command: string }
/** An environment as it is typed. A part is undefined until it is added. */
export interface EnvironmentDraft { devServer?: string; setup?: string; files?: string; actions: DraftAction[] }

export const draftOf = ({ devServer, setup, files, actions = [] }: ProjectEnvironment = {}): EnvironmentDraft =>
  ({ devServer, setup, files: files?.join(', '), actions: actions.map((action, id) => ({ id, ...action })) });

/** What a draft stands for, or what is left to do before it can be kept. */
export function readDraft({ devServer, setup, files, actions }: EnvironmentDraft): { environment: ProjectEnvironment; problem?: undefined } | { problem: string } {
  if (actions.some(({ name, command }) => !name.trim() || !command.trim())) return { problem: 'Finish or remove the empty action' };
  const listed = [...new Set(files?.split(/[,\n]/).map((file) => file.trim()).filter(Boolean))];
  const read = projectEnvironment.safeParse({
    ...(devServer?.trim() && { devServer }), ...(setup?.trim() && { setup }), ...(listed.length && { files: listed }),
    ...(actions.length && { actions: actions.map(({ name, command }) => ({ name, command })) }),
  });
  return read.success ? { environment: read.data } : { problem: read.error.issues[0]!.message };
}
