import { useEffect, useId, useRef } from 'react';
import type { ReactNode } from 'react';
import { matchesSheet } from '@ui-sdk/core';
import { Command, CommandInput, CommandItem, CommandList } from '@ui-sdk/react/command';
import { Popover, PopoverContent, PopoverTitle, PopoverTrigger } from '@ui-sdk/react/popover';
import { BranchList } from '../branch-picker/branch-list';
import type { BranchChoice, BranchFolder } from '../branch-picker/branch-list';
import { FolderRow } from '../branch-picker/folder-row';
import { CheckIcon, ChevronRightIcon, FolderIcon } from '../icons';
import { Mark, PickerLabel, pickerPopup, pickerRow } from '../picker-parts';
import { pickerFocus } from '../sheet';
import { Tooltip } from '../tooltip/tooltip';
import { ProjectList } from './project-list';
import type { ProjectChoice } from './project-list';

export interface WherePlace {
  value: string;
  label: string;
  detail?: string;
  icon: ReactNode;
  /** Where it runs now. */
  current?: boolean;
  disabled?: boolean;
}

/** What the panel shows: everything, the projects, or one folder's branches as `folder:` and its value. */
export type WhereView = 'home' | 'project' | `folder:${string}`;

/** Where a thread runs, as one button: its project, the machine or worktree, and the branch of each folder. */
export function WherePicker({ icon, title, aside, name, view, onView, disabled, project, places, folders, locked, branches = [], onPick, onCreate, onInit }: {
  icon: ReactNode;
  title: string;
  /** What is not the default, or the branch. `short` is what a narrow box shows; without it the words are dropped there. */
  aside?: { text: string; short?: string };
  /** All of it in words, for assistive technology. */
  name: string;
  /** Unset while closed. */
  view?: WhereView;
  onView(view?: WhereView): void;
  disabled?: boolean;
  /** Absent once a thread has started. An id the list does not have is a project that is gone. */
  project?: { projects: readonly ProjectChoice[]; value?: string; onChoose(id?: string): void; onCreate?(): void };
  places?: { label: string; items: readonly WherePlace[]; onChoose(value: string): void };
  folders?: readonly BranchFolder[];
  /** Set when no branch can be switched, with the reason when there is one to give. */
  locked?: true | string;
  /** Of the folder being shown. */
  branches?: readonly BranchChoice[];
  onPick?(folder: string, branch: BranchChoice): void;
  onCreate?(folder: string, name: string): void;
  onInit?(folder: string): void;
}) {
  const inputId = useId().replace(/[^a-zA-Z0-9_-]/g, '');
  const body = useRef<HTMLDivElement>(null);
  const previous = useRef<WhereView>(undefined);
  // `/project` and its shortcut open the projects alone, so choosing one there is all there is to do.
  const direct = useRef(false);
  if (view === 'home') direct.current = false;
  else if (view === 'project' && !previous.current) direct.current = true;
  // Moving between the lists keeps the keyboard in the one that shows. A phone's sheet leaves its keyboard down.
  useEffect(() => {
    const before = previous.current;
    previous.current = view;
    if (!view || !before || view === before) return;
    if (matchesSheet()) body.current?.focus();
    else document.getElementById(inputId)?.focus();
  }, [view, inputId]);
  const folder = view?.startsWith('folder:') ? folders?.find(({ value }) => value === view.slice(7)) : undefined;
  const chosen = project?.projects.find(({ id }) => id === project.value);
  const home = () => onView('home');

  return <Popover presentation="auto" open={Boolean(view)} onOpenChange={(open) => onView(open ? 'home' : undefined)}>
    <Tooltip text="Where it runs"><PopoverTrigger type="button" aria-label={`Where it runs: ${name}`} disabled={disabled}
      className="ui-chip ui-press enabled:hover:bg-raised enabled:hover:text-ink data-open:bg-selected data-open:text-ink disabled:opacity-50">
      <span aria-hidden="true" className="grid shrink-0 place-items-center">{icon}</span>
      <span className="min-w-0 max-w-40 truncate">{title}</span>
      {aside && <span className={`font-normal text-subtle ${aside.short ? 'shrink-0' : 'min-w-0 max-w-32 truncate @max-md:hidden'}`}>
        {aside.short ? <><span className="@max-md:hidden">{aside.text}</span><span className="@md:hidden">{aside.short}</span></> : aside.text}
      </span>}
    </PopoverTrigger></Tooltip>
    <PopoverContent side="top" align="start" sideOffset={12} collisionPadding={12} initialFocus={pickerFocus('#' + inputId)} className={`${pickerPopup} w-88`}>
      <PopoverTitle className="sr-only">Where it runs</PopoverTitle>
      <div ref={body} tabIndex={-1} className="ui-focus-delegate min-h-0 overflow-y-auto">
        {view === 'project' && project ? <ProjectList inputId={inputId} projects={project.projects} value={project.value} onBack={home}
          onChoose={(id) => { onView(direct.current ? undefined : 'home'); project.onChoose(id); }}
          onCreate={project.onCreate && (() => { onView(undefined); project.onCreate!(); })} />
          : folder?.branch ? <BranchList key={folder.value} inputId={inputId} from={folder.branch} branches={branches}
            back={{ label: 'Back to where it runs', title: folder.name, onBack: home }}
            onPick={(branch) => { onView(undefined); if (!branch.current) onPick?.(folder.value, branch); }}
            onCreate={(name) => { onView(undefined); onCreate?.(folder.value, name); }} />
            : <Command key="home" filter={false} className="flex w-full flex-col border-0 bg-transparent">
              <CommandInput id={inputId} aria-label="Where it runs" readOnly className="sr-only" />
              <CommandList aria-label="Where it runs" className="ui-dividers max-h-none overflow-visible p-0">
                {project && <div role="presentation" className="p-2">
                  <CommandItem value="project" label="Project" aria-description={chosen?.name ?? 'No project'} className={pickerRow} onSelect={() => onView('project')}>
                    <Mark className="text-muted"><FolderIcon size={16} /></Mark>
                    <span className="min-w-0 flex-1 truncate">{chosen?.name ?? (project.value ? 'Unavailable project' : 'No project')}</span>
                    <span className="shrink-0 text-xs text-subtle">Project</span><Mark className="text-subtle"><ChevronRightIcon size={12} /></Mark>
                  </CommandItem>
                </div>}
                {places && <div role="presentation" className="p-2">
                  <PickerLabel>{places.label}</PickerLabel>
                  {places.items.map((place) => <CommandItem key={place.value} value={`place:${place.value}`} label={place.label} disabled={place.disabled}
                    aria-description={[place.current && 'Current', place.detail].filter(Boolean).join('. ') || undefined}
                    className={`${pickerRow} data-disabled:opacity-100! ${place.detail ? 'items-start! py-1' : ''}`} onSelect={() => places.onChoose(place.value)}>
                    <span className="grid h-5 place-items-center"><Mark className="text-muted">{place.icon}</Mark></span>
                    <span className="grid min-w-0 flex-1">
                      <span className="truncate">{place.label}</span>
                      {place.detail && <span className="text-caption text-subtle wrap-anywhere">{place.detail}</span>}
                    </span>
                    <span className="grid h-5 place-items-center"><Mark>{place.current && <CheckIcon size={16} />}</Mark></span>
                  </CommandItem>)}
                </div>}
                {folders && folders.length > 0 && <div role="presentation" className="p-2">
                  <PickerLabel>{folders.length > 1 ? 'Folders' : 'Folder'}</PickerLabel>
                  {folders.map((entry) => <FolderRow key={entry.value} folder={entry} locked={Boolean(locked)}
                    onOpen={() => onView(`folder:${entry.value}`)} onInit={() => onInit?.(entry.value)} />)}
                </div>}
              </CommandList>
              {typeof locked === 'string' && <p role="status" className="rule-t m-0 px-4 py-2 text-xs text-muted">{locked}</p>}
            </Command>}
      </div>
    </PopoverContent>
  </Popover>;
}
