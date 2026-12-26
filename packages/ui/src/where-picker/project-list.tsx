import { useState } from 'react';
import { Command, CommandItem, CommandList } from '@ui-sdk/react/command';
import { CheckIcon, FolderAddIcon, FolderIcon } from '../icons';
import { Mark, PickerSearch, pickerRow } from '../picker-parts';

export interface ProjectChoice {
  id: string;
  name: string;
  folders: readonly { name: string; parent: string }[];
}

/** The project a thread starts in, found by its name or by one of its folders. */
export function ProjectList({ inputId, projects, value, onChoose, onCreate, onBack }: {
  inputId: string;
  projects: readonly ProjectChoice[];
  value?: string;
  onChoose(id?: string): void;
  onCreate?(): void;
  onBack(): void;
}) {
  const [query, setQuery] = useState('');
  const wanted = query.trim().toLowerCase();
  const found = projects.filter(({ name, folders }) => [name, ...folders.flatMap((folder) => [folder.name, folder.parent])]
    .some((text) => text.toLowerCase().includes(wanted)));
  /** Where a project is, only when another has its name. */
  const where = ({ id, name, folders }: ProjectChoice) => projects.some((other) => other.id !== id && other.name === name) ? folders[0]?.parent : undefined;
  return <Command filter={false} query={query} onQueryChange={setQuery} className="flex w-full flex-col border-0 bg-transparent">
    <PickerSearch id={inputId} label="Find a project or folder" back={{ label: 'Back to where it runs', onBack }} />
    <CommandList aria-label="Projects" className="max-h-none overflow-visible p-0">
      <div role="presentation" className="max-h-56 overflow-y-auto overscroll-contain p-2">
        {found.map((project) => {
          const parent = where(project);
          const inside = wanted && !project.name.toLowerCase().includes(wanted)
            ? project.folders.find(({ name }) => name.toLowerCase().includes(wanted))?.name : undefined;
          return <CommandItem key={project.id} value={project.id} label={project.name} aria-description={project.id === value ? 'Current' : undefined}
            className={pickerRow} onSelect={() => onChoose(project.id)}>
            <Mark className="text-muted"><FolderIcon size={16} /></Mark>
            <span className="min-w-0 flex-1 truncate">{project.name}{parent && <span className="text-xs text-subtle"> in {parent}</span>}</span>
            {(inside || project.folders.length > 1) && <span className="shrink-0 text-xs text-subtle">{inside ? `has ${inside}` : `${project.folders.length} folders`}</span>}
            <Mark>{project.id === value && <CheckIcon size={16} />}</Mark>
          </CommandItem>;
        })}
        {!found.length && <p role="status" className="m-0 px-2 py-1 text-xs text-muted">{projects.length ? 'No projects match' : 'No projects yet'}</p>}
      </div>
      <div role="presentation" className="rule-t p-2">
        <CommandItem value="no-project" label="No project" aria-description={value ? undefined : 'Current'} className={pickerRow} onSelect={() => onChoose()}>
          <Mark className="text-muted"><FolderIcon size={16} /></Mark><span className="min-w-0 flex-1">No project</span>
          <span className="shrink-0 text-xs text-subtle">Starts in an empty folder</span><Mark>{!value && <CheckIcon size={16} />}</Mark>
        </CommandItem>
        {onCreate && <CommandItem value="new-project" label="New project" className={pickerRow} onSelect={onCreate}>
          <Mark className="text-muted"><FolderAddIcon size={16} /></Mark><span>New project</span>
        </CommandItem>}
      </div>
    </CommandList>
  </Command>;
}
