import type { ComponentProps } from 'react';
import type { GitRepository, WorkspaceScope } from '@yokai/workbench-contract';
import { BranchIcon, FolderIcon, LaptopIcon, WhereChoices, WherePicker, WorktreeIcon } from '@yokai/ui';
import type { WhereView } from '@yokai/ui';
import { GitProblemDialog } from './git-problem-dialog';
import { useBranchSwitch } from './use-branch-switch';
import { branchLabel, copies, useGitActions, useRepositories } from './use-git';

type Picker = ComponentProps<typeof WherePicker>;
type Choices = ComponentProps<typeof WhereChoices>;

const base = (folder: string) => folder.split(/[/\\]/).filter(Boolean).pop() ?? folder;
/** The folder a repository is in, for two with one name. */
const parentOf = (folder: string) => base(folder.slice(0, folder.length - base(folder).length));
/** A worktree goes by its branch, without the prefix they all share. */
const worktreeName = (branch: string) => branch.replace(/^yokai[/-]/, '');

/** The one branch every repository is on, or how many folders there are when they differ. */
function branchOf(repositories: readonly GitRepository[]) {
  const names = new Set(repositories.filter(({ repository }) => repository).map(branchLabel));
  return names.size > 1 ? `${repositories.length} folders` : [...names][0];
}

interface Where {
  /** Absent where there are no folders to read: no project, or a Mac that cannot be asked. */
  scope?: WorkspaceScope;
  stamp?: string;
  /** The paired Mac it runs on. */
  machine?: string;
  view?: WhereView;
  onView(view?: WhereView): void;
  disabled?: boolean;
}

/** The folders of a thread or project with their branches, and what switching one of them needs. */
function useWhereFolders({ scope, stamp, view }: Where, planned: boolean, checkout?: string) {
  const read = scope ?? { kind: 'project', projectId: '' };
  const { data } = useRepositories(read, stamp, Boolean(scope));
  const repositories = scope && data || [];
  const actions = useGitActions(read);
  const inside = view?.startsWith('folder:') ? repositories.find(({ folder }) => folder === view.slice(7)) : undefined;
  const branches = useBranchSwitch(read, inside, actions, Boolean(inside));
  const find = (folder: string) => repositories.find((entry) => entry.folder === folder)!;
  const lists = {
    folders: repositories.map((entry, index) => ({
      value: entry.folder, name: entry.name, primary: repositories.length > 1 && index === 0, changes: planned ? 0 : entry.changes,
      ...(repositories.some((other) => other !== entry && other.name === entry.name) && { parent: parentOf(entry.folder) }),
      ...(entry.repository && { branch: branchLabel(entry) }),
      ...((planned ? !copies(entry) : checkout && !entry.copied) && { note: 'Edited in place' }),
    })),
    locked: planned || (repositories.some(({ busy }) => busy) ? 'Stop the agent to switch branch' : actions.running ? 'Git is busy' : undefined),
    branches: branches.choices, onInit: branches.init,
    onPick: (folder, choice) => branches.pick(find(folder), choice), onCreate: (folder, name) => branches.create(find(folder), name),
  } satisfies Partial<Picker>;
  const dialogs = <>
    {branches.dialog}
    <GitProblemDialog title={actions.problem?.action === 'init' ? 'Git not initialized' : 'Branch not changed'}
      problem={actions.problem} onClose={() => actions.setProblem(undefined)} />
  </>;
  return { lists, dialogs, repositories, branch: branchOf(repositories) };
}

/** The composer's button for where a started thread runs. The header names the project, so it says the branch, the worktree or the other Mac. */
export function WhereControl({ worktree, places, ...where }: Where & {
  /** The branch of the thread's own checkout. */
  worktree?: { branch: string };
  places?: Picker['places'];
}) {
  const { machine, view, onView, disabled } = where;
  const checkout = worktree && worktreeName(worktree.branch);
  const { lists, dialogs, branch } = useWhereFolders(where, false, checkout);
  const face = machine ? { icon: <LaptopIcon size={16} />, title: machine, aside: checkout ?? branch ? { text: (checkout ?? branch)! } : undefined, name: `On ${machine}${checkout ? `, worktree ${checkout}` : ''}` }
    : checkout ? { icon: <WorktreeIcon size={16} />, title: checkout, name: `Worktree ${checkout}` }
      : { icon: branch ? <BranchIcon size={16} /> : <LaptopIcon size={16} />, title: branch ?? 'Local', name: branch ? `Local, on ${branch}` : 'Local' };
  return <><WherePicker {...face} {...lists} view={view} onView={onView} disabled={disabled} places={places} />{dialogs}</>;
}

/** Where a new thread will run, a button for each choice. */
export function WhereSetup({ worktree, project, places, ...where }: Where & {
  /** It starts in a checkout of its own. */
  worktree: boolean;
  project: Choices['project'];
  /** Absent when it can only run here. */
  places?: Pick<NonNullable<Choices['place']>, 'items' | 'onChoose'>;
}) {
  const { machine, view, onView, disabled } = where;
  const { lists, dialogs, repositories, branch } = useWhereFolders(where, worktree);
  const several = repositories.length > 1;
  const count = `${repositories.length} folders`;
  // A checkout of its own has a branch of its own, but which of several folders are copied is still worth a look.
  const face: Choices['branch'] = !repositories.length || worktree && !several ? undefined
    : several && (worktree || !branch || branch === count) ? { icon: branch && !worktree ? <BranchIcon size={16} /> : <FolderIcon size={16} />, title: count }
      : { icon: <BranchIcon size={16} />, title: branch ?? 'No Git', ...(several && { aside: { text: count, short: count } }) };
  return <><WhereChoices {...lists} project={project} view={view} onView={onView} disabled={disabled} branch={face}
    place={places && { ...places, icon: worktree ? <WorktreeIcon size={16} /> : <LaptopIcon size={16} />, title: worktree ? 'New worktree' : machine ?? 'Local' }} />{dialogs}</>;
}
