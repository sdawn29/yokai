import type { ReactNode } from 'react';
import { BranchList } from '../branch-picker/branch-list';
import type { BranchChoice, BranchFolder } from '../branch-picker/branch-list';
import { FolderIcon } from '../icons';
import { ProjectList } from './project-list';
import type { ProjectChoice } from './project-list';
import { WhereButton } from './where-button';
import type { WhereFace } from './where-button';
import { FolderRows, PlaceRows, WhereList } from './where-lists';
import type { WherePlace } from './where-lists';

/** The list that shows: everything about a started thread, one choice of a new one, or a folder's branches as `folder:` and its value. */
export type WhereView = 'home' | 'project' | 'place' | 'folders' | `folder:${string}`;

interface Folders {
  folders?: readonly BranchFolder[];
  /** Set when no branch can be switched, with the reason when there is one to give. */
  locked?: true | string;
  /** Of the folder being shown. */
  branches?: readonly BranchChoice[];
  onPick?(folder: string, branch: BranchChoice): void;
  onCreate?(folder: string, name: string): void;
  onInit?(folder: string): void;
}
interface Shown {
  /** Unset while closed. */
  view?: WhereView;
  onView(view?: WhereView): void;
  disabled?: boolean;
}

const folderOf = (folders: readonly BranchFolder[] | undefined, view?: WhereView) =>
  view?.startsWith('folder:') ? folders?.find(({ value, branch }) => branch && value === view.slice(7)) : undefined;

/** Where a started thread runs, as one button: the machine or worktree, and the branch of each folder. */
export function WherePicker({ view, onView, disabled, places, folders, locked, branches = [], onPick, onCreate, onInit, ...face }: WhereFace & Folders & Shown & {
  places?: { label: string; items: readonly WherePlace[]; onChoose(value: string): void };
}) {
  const folder = folderOf(folders, view);
  return <WhereButton {...face} label="Where it runs" step={view} onOpen={(open) => onView(open ? 'home' : undefined)} disabled={disabled}>
    {(inputId) => folder ? <BranchList key={folder.value} inputId={inputId} from={folder.branch!} branches={branches}
      back={{ label: 'Back to where it runs', title: folder.name, onBack: () => onView('home') }}
      onPick={(branch) => { onView(undefined); if (!branch.current) onPick?.(folder.value, branch); }}
      onCreate={(name) => { onView(undefined); onCreate?.(folder.value, name); }} />
      : <WhereList inputId={inputId} label="Where it runs" locked={locked}>
        {places && <PlaceRows {...places} />}
        {folders && folders.length > 0 && <FolderRows folders={folders} locked={locked} onOpen={(value) => onView(`folder:${value}`)} onInit={onInit} />}
      </WhereList>}
  </WhereButton>;
}

/** Where a new thread will run, as a button for each choice: its project, the machine or worktree, and the branches of its folders. */
export function WhereChoices({ view, onView, disabled, project, place, branch, folders = [], locked, branches = [], onPick, onCreate, onInit }: Folders & Shown & {
  /** An id the list does not have is a project that is gone. */
  project: { name: string; projects: readonly ProjectChoice[]; value?: string; onChoose(id?: string): void; onCreate?(): void };
  place?: { icon: ReactNode; title: string; items: readonly WherePlace[]; onChoose(value: string): void };
  /** Absent while there is no branch or folder to choose. */
  branch?: Omit<WhereFace, 'name'>;
}) {
  const folder = folderOf(folders, view);
  const several = folders.length > 1;
  const [only] = folders;
  // One folder has nothing to choose before its branches. What cannot be switched says why in the list of folders.
  const start: WhereView = !several && only?.branch && !locked ? `folder:${only.value}` : 'folders';
  const toggle = (to: WhereView) => (open: boolean) => onView(open ? to : undefined);
  // With several folders the next one is often switched too. One with changes asks about them first, in a dialog.
  const after = (changes?: number) => onView(several && !changes ? 'folders' : undefined);
  return <div role="group" aria-label="Where it runs" className="flex min-w-0 flex-wrap items-center gap-2">
    <WhereButton outlined label="Project" name={project.name} icon={<FolderIcon size={16} />} title={project.name} disabled={disabled}
      step={view === 'project' ? view : undefined} onOpen={toggle('project')}>
      {(inputId) => <ProjectList inputId={inputId} projects={project.projects} value={project.value}
        onChoose={(id) => { onView(undefined); project.onChoose(id); }}
        onCreate={project.onCreate && (() => { onView(undefined); project.onCreate!(); })} />}
    </WhereButton>
    {place && <WhereButton outlined label="Run in" name={place.title} icon={place.icon} title={place.title} disabled={disabled}
      step={view === 'place' ? view : undefined} onOpen={toggle('place')}>
      {(inputId) => <WhereList inputId={inputId} label="Run in">
        <PlaceRows label="Run in" items={place.items} onChoose={(value) => { onView(undefined); place.onChoose(value); }} />
      </WhereList>}
    </WhereButton>}
    {branch && <WhereButton outlined label={several ? 'Folders' : 'Branch'} hint={several ? 'Folders and branches' : 'Branch'}
      {...branch} name={[branch.title, branch.aside?.text].filter(Boolean).join(', ')} disabled={disabled}
      step={view === 'folders' || view?.startsWith('folder:') ? view : undefined} onOpen={toggle(start)}>
      {(inputId) => folder ? <BranchList key={folder.value} inputId={inputId} from={folder.branch!} branches={branches}
        back={several ? { label: 'Back to folders', title: folder.name, onBack: () => onView('folders') } : undefined}
        onPick={(choice) => { after(choice.current ? 0 : folder.changes); if (!choice.current) onPick?.(folder.value, choice); }}
        onCreate={(name) => { after(); onCreate?.(folder.value, name); }} />
        : <WhereList inputId={inputId} label={several ? 'Folders' : 'Folder'} locked={locked}>
          <FolderRows folders={folders} locked={locked} onOpen={(value) => onView(`folder:${value}`)} onInit={onInit} />
        </WhereList>}
    </WhereButton>}
  </div>;
}
