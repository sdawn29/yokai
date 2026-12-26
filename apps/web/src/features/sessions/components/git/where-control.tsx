import type { ComponentProps } from 'react';
import type { GitRepository, WorkspaceScope } from '@yokai/workbench-contract';
import { BranchIcon, FolderIcon, LaptopIcon, WherePicker, WorktreeIcon } from '@yokai/ui';
import type { WhereView } from '@yokai/ui';
import { GitProblemDialog } from './git-problem-dialog';
import { useBranchSwitch } from './use-branch-switch';
import { branchLabel, copies, useGitActions, useRepositories } from './use-git';

type Picker = ComponentProps<typeof WherePicker>;

const base = (folder: string) => folder.split(/[/\\]/).filter(Boolean).pop() ?? folder;
/** The folder a repository is in, for two with one name. */
const parentOf = (folder: string) => base(folder.slice(0, folder.length - base(folder).length));
/** A worktree goes by its branch, without the prefix they all share. */
const worktreeName = (branch: string) => branch.replace(/^yokai\//, '');

/** The one branch every repository is on, or how many folders there are when they differ. */
function branchOf(repositories: readonly GitRepository[]) {
  const names = new Set(repositories.filter(({ repository }) => repository).map(branchLabel));
  return names.size > 1 ? `${repositories.length} folders` : [...names][0];
}

/**
 * The composer's button for where a thread runs. Before it starts the button names the project, and only what is not the
 * default. Afterwards the header names the project, so the button says the branch, the worktree or the other Mac.
 */
export function WhereControl({ scope, stamp, worktree, machine, view, onView, disabled, project, places }: {
  /** Absent where there are no folders to read: no project, or a Mac that cannot be asked. */
  scope?: WorkspaceScope;
  stamp?: string;
  /** `planned` before the first message, or the branch of a started thread's own checkout. */
  worktree?: 'planned' | { branch: string };
  /** The paired Mac it runs on. */
  machine?: string;
  view?: WhereView;
  onView(view?: WhereView): void;
  disabled?: boolean;
  /** Absent once the thread has started. */
  project?: NonNullable<Picker['project']> & { name: string };
  places?: Picker['places'];
}) {
  const read = scope ?? { kind: 'project', projectId: '' };
  const { data } = useRepositories(read, stamp, Boolean(scope));
  const repositories = scope && data || [];
  const actions = useGitActions(read);
  const inside = view?.startsWith('folder:') ? repositories.find(({ folder }) => folder === view.slice(7)) : undefined;
  const branches = useBranchSwitch(read, inside, actions, Boolean(inside));
  const planned = worktree === 'planned';
  const checkout = typeof worktree === 'object' ? worktreeName(worktree.branch) : undefined;
  const branch = branchOf(repositories);
  const find = (folder: string) => repositories.find((entry) => entry.folder === folder)!;

  const face = project ? {
    icon: planned ? <WorktreeIcon size={16} /> : machine ? <LaptopIcon size={16} /> : <FolderIcon size={16} />, title: project.name,
    aside: planned ? { text: 'New worktree', short: 'Worktree' } : machine ? { text: machine, short: machine } : branch ? { text: branch } : undefined,
    name: [project.name, planned ? 'New worktree' : machine ?? branch].filter(Boolean).join(', '),
  } : machine ? { icon: <LaptopIcon size={16} />, title: machine, aside: checkout ?? branch ? { text: (checkout ?? branch)! } : undefined, name: `On ${machine}${checkout ? `, worktree ${checkout}` : ''}` }
    : checkout ? { icon: <WorktreeIcon size={16} />, title: checkout, name: `Worktree ${checkout}` }
      : { icon: branch ? <BranchIcon size={16} /> : <LaptopIcon size={16} />, title: branch ?? 'Local', name: branch ? `Local, on ${branch}` : 'Local' };

  return <>
    <WherePicker {...face} view={view} onView={onView} disabled={disabled} project={project} places={places}
      folders={repositories.map((entry, index) => ({
        value: entry.folder, name: entry.name, primary: repositories.length > 1 && index === 0, changes: planned ? 0 : entry.changes,
        ...(repositories.some((other) => other !== entry && other.name === entry.name) && { parent: parentOf(entry.folder) }),
        ...(entry.repository && { branch: branchLabel(entry) }),
        ...((planned ? !copies(entry) : checkout && !entry.copied) && { note: 'Edited in place' }),
      }))}
      locked={planned || (repositories.some(({ busy }) => busy) ? 'Stop the agent to switch branch' : actions.running ? 'Git is busy' : undefined)}
      branches={branches.choices} onInit={branches.init}
      onPick={(folder, choice) => branches.pick(find(folder), choice)} onCreate={(folder, name) => branches.create(find(folder), name)} />
    {branches.dialog}
    <GitProblemDialog title={actions.problem?.action === 'init' ? 'Git not initialized' : 'Branch not changed'}
      problem={actions.problem} onClose={() => actions.setProblem(undefined)} />
  </>;
}
