import type { Project } from '@yokai/workbench-contract';
import { ActionMenu, PlayIcon } from '@yokai/ui';

/** The commands of the thread's project. Each runs in a terminal of its own, where it can be watched and stopped. */
export function ProjectActions({ project, onRun }: { project?: Project; onRun(command: string): void }) {
  const actions = project?.environment?.actions;
  if (!actions) return null;
  return <ActionMenu label="Run an action" trigger={<PlayIcon size={16} />}
    items={actions.map(({ name, command }, index) => ({ value: String(index), label: name, detail: command.length > 80 ? `${command.slice(0, 79)}…` : command }))}
    onAction={(value) => { const action = actions[Number(value)]; if (action) onRun(action.command); }} />;
}
