import { useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import type { Project, ProjectOverride } from '@yokai/workbench-contract';
import { Button, ChevronRightIcon, Modal, PageGroup, Notice, PageHeading, FolderIcon } from '@yokai/ui';
import { preferencesOptions, usePreferences, useSetPreferences } from '../../../app/preferences';
import { workbenchClient } from '../../../platform/client';
import { NewProjectDialog, projectFolderLabel, useProjects, useRemoveProject } from '../../projects';
import { useAgentSnapshot } from '../../sessions';
import { accessOptions, agentOptions } from '../data/use-setting-groups';
import { Choice, SettingRows } from './rows';

const inherit = 'default';

export function ProjectSettings({ openId, onOpen }: { openId?: string; onOpen(id?: string): void }) {
  const projects = useProjects();
  const sessions = useAgentSnapshot().data?.sessions ?? [];
  const project = projects.data?.find(({ id }) => id === openId);
  if (project) return <ProjectDetail project={project} onBack={() => onOpen(undefined)} />;

  return <PageGroup label="Projects" id="settings-projects" action={workbenchClient.mode === 'desktop'
    ? <NewProjectDialog onCreated={(added) => onOpen(added.id)} /> : undefined}>
    {projects.data?.length ? <ul className="ui-list">{projects.data.map(({ id, name, folders }) => {
      const threads = sessions.filter((session) => session.projectId === id).length;
      return <li key={id}>
        <button type="button" className="ui-list-link min-h-11 w-full cursor-pointer justify-between gap-3 border-0 bg-transparent text-start" onClick={() => onOpen(id)}>
          <FolderIcon size={16} className="shrink-0 text-subtle" />
          <span className="grid min-w-0 flex-1">
            <span className="truncate text-ui font-medium">{name}</span>
            <span className="truncate text-xs text-subtle">{folders.map(projectFolderLabel).join(', ')}</span>
          </span>
          <span className="shrink-0 text-xs text-subtle">{threads === 1 ? '1 thread' : `${threads} threads`}</span>
          <ChevronRightIcon size={12} className="shrink-0 text-subtle" />
        </button>
      </li>;
    })}</ul> : projects.error ? <Notice>{projects.error.message}</Notice>
      : <p className="ui-list px-3 py-3 text-ui text-muted">No projects yet. Add one to give its threads shared folders.</p>}
  </PageGroup>;
}

function ProjectDetail({ project, onBack }: { project: Project; onBack(): void }) {
  const preferences = usePreferences();
  const save = useSetPreferences();
  const cache = useQueryClient();
  const remove = useRemoveProject();
  const [asked, setAsked] = useState(false);
  const override = preferences.projects[project.id] ?? {};

  function change(patch: ProjectOverride) {
    const next = Object.fromEntries(Object.entries({ ...override, ...patch }).filter(([, value]) => value !== undefined));
    const others = Object.fromEntries(Object.entries(preferences.projects).filter(([id]) => id !== project.id));
    save.mutate({ projects: { ...others, ...(Object.keys(next).length && { [project.id]: next }) } });
  }
  const reset = (key: keyof ProjectOverride) => override[key] === undefined ? undefined : () => change({ [key]: undefined });

  return <>
    <PageHeading title={project.name} id="settings-panel" description="Overrides apply to threads in this project." />
    <PageGroup label="Folders" id="settings-project-folders">
      <SettingRows rows={project.folders.map((folder) => ({ id: folder.id, label: projectFolderLabel(folder), control: null }))} />
    </PageGroup>
    <PageGroup label="Overrides" id="settings-project-overrides">
      <SettingRows rows={[
        { id: 'agent', label: 'Agent', description: 'Overrides Defaults.', reset: reset('agent'),
          control: <Choice label="Agent" value={agentOptions.find(({ value }) => value === override.agent)?.value ?? inherit} options={[{ value: inherit, label: 'Use default' }, ...agentOptions]}
            onChange={(value) => change({ agent: value === inherit ? undefined : value })} /> },
        { id: 'access', label: 'Access level', description: 'Overrides Permissions.', reset: reset('access'),
          control: <Choice label="Access level" value={override.access ?? inherit} options={[{ value: inherit, label: 'Use default' }, ...accessOptions]}
            onChange={(value) => change({ access: value === inherit ? undefined : value })} /> },
        { id: 'planMode', label: 'Start in Plan mode', description: 'Overrides Defaults.', reset: reset('planMode'),
          control: <Choice label="Start in Plan mode" value={override.planMode === undefined ? inherit : override.planMode ? 'on' : 'off'}
            options={[{ value: inherit, label: 'Use default' }, { value: 'off', label: 'Off' }, { value: 'on', label: 'On' }]}
            onChange={(value) => change({ planMode: value === inherit ? undefined : value === 'on' })} /> },
      ]} />
    </PageGroup>
    {(remove.error || save.error) && <Notice>{(remove.error ?? save.error)!.message}</Notice>}
    <PageGroup label="Project" id="settings-project-remove">
      <SettingRows rows={[{ id: 'remove', label: 'Remove project', description: 'Threads are kept. Folders are not touched.',
        control: <Button variant="danger" disabled={remove.isPending} aria-label="Remove project" onClick={() => setAsked(true)}>Remove</Button> }]} />
    </PageGroup>
    <Modal title={`Remove ${project.name}?`} open={asked} initialFocus="#remove-project-cancel" onOpenChange={setAsked}>
      <p className="mt-3 text-ui text-muted">Its threads are kept without a project. Folders are not touched.</p>
      <div className="mt-4 flex justify-end gap-2">
        <Button id="remove-project-cancel" variant="secondary" onClick={() => setAsked(false)}>Cancel</Button>
        <Button variant="danger" onClick={() => {
          setAsked(false);
          remove.mutate(project.id, { onSuccess: () => {
            // Main drops the project's overrides with it.
            void cache.invalidateQueries({ queryKey: preferencesOptions.queryKey });
            onBack();
          } });
        }}>Remove project</Button>
      </div>
    </Modal>
  </>;
}
