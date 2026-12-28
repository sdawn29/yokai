import { useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import type { Project, ProjectOverride } from '@yokai/workbench-contract';
import { Button, ChevronRightIcon, Notice, FolderIcon, ConfirmDialog, FolderAddIcon, TrashIcon } from '@yokai/ui';
import { preferencesOptions, usePreferences, useSetPreferences } from '../../../app/preferences';
import { NewProjectDialog, projectFolderLabel, useProjects, useRemoveProject } from '../../projects';
import { useAgentSnapshot } from '../../sessions';
import { useShortcut } from '../../shortcuts';
import { accessOptions, agentOptions } from '../data/use-setting-groups';
import { EnvironmentSetting } from './environment-setting';
import { Choice, SettingEmpty, SettingRows, SettingSection } from './rows';

const inherit = 'default';

export function ProjectSettings({ openId, onOpen }: { openId?: string; onOpen(id?: string): void }) {
  const projects = useProjects();
  const sessions = useAgentSnapshot().data?.sessions ?? [];
  const project = projects.data?.find(({ id }) => id === openId);
  if (project) return <ProjectDetail project={project} onBack={() => onOpen(undefined)} />;

  return <SettingSection label="All projects" id="settings-projects" hideLabel>
    {projects.data?.length ? <SettingRows rows={projects.data.map(({ id, name, folders }) => {
      const threads = sessions.filter((session) => session.projectId === id).length;
      return {
        id, label: name, description: folders.map(projectFolderLabel).join(', '), icon: <FolderIcon size={16} />, onOpen: () => onOpen(id),
        control: <>
          <span className="text-xs text-subtle">{threads === 1 ? '1 thread' : `${threads} threads`}</span>
          <ChevronRightIcon size={12} className="shrink-0 text-subtle" />
        </>,
      };
    })} /> : projects.error ? <Notice>{projects.error.message}</Notice>
      : <SettingEmpty>No projects yet. Add one to give its threads shared folders.</SettingEmpty>}
  </SettingSection>;
}

/** Stands beside the page's title. */
export function NewProject({ onCreated }: { onCreated(id: string): void }) {
  const [open, setOpen] = useState(false);
  useShortcut('project.new', () => setOpen(true));
  return <>
    <Button variant="secondary" aria-haspopup="dialog" onClick={() => setOpen(true)}><FolderAddIcon size={16} />New project</Button>
    <NewProjectDialog control={{ open, onClose: () => setOpen(false) }} onCreated={({ id }) => onCreated(id)} />
  </>;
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
    <SettingSection label="Folders" id="settings-project-folders">
      <SettingRows rows={project.folders.map((folder) => ({ id: folder.id, label: projectFolderLabel(folder), icon: <FolderIcon size={16} /> }))} />
    </SettingSection>
    <EnvironmentSetting key={project.id} project={project} />
    <SettingSection label="Overrides" id="settings-project-overrides">
      <SettingRows rows={[
        { id: 'agent', label: 'Agent', description: 'Overrides New threads.', reset: reset('agent'),
          control: <Choice label="Agent" value={agentOptions.find(({ value }) => value === override.agent)?.value ?? inherit} options={[{ value: inherit, label: 'Use default' }, ...agentOptions]}
            onChange={(value) => change({ agent: value === inherit ? undefined : value })} /> },
        { id: 'access', label: 'Access level', description: 'Overrides Permissions.', reset: reset('access'),
          control: <Choice label="Access level" value={override.access ?? inherit} options={[{ value: inherit, label: 'Use default' }, ...accessOptions]}
            onChange={(value) => change({ access: value === inherit ? undefined : value })} /> },
        { id: 'planMode', label: 'Plan mode', description: 'Overrides New threads.', reset: reset('planMode'),
          control: <Choice label="Plan mode" value={override.planMode === undefined ? inherit : override.planMode ? 'on' : 'off'}
            options={[{ value: inherit, label: 'Use default' }, { value: 'off', label: 'Off' }, { value: 'on', label: 'On' }]}
            onChange={(value) => change({ planMode: value === inherit ? undefined : value === 'on' })} /> },
      ]} />
    </SettingSection>
    {(remove.error || save.error) && <Notice>{(remove.error ?? save.error)!.message}</Notice>}
    <SettingSection label="Project" id="settings-project-remove">
      <SettingRows rows={[{ id: 'remove', label: 'Remove project', description: 'Threads are kept. Folders are not touched.',
        control: <Button variant="danger" disabled={remove.isPending} aria-label="Remove project" onClick={() => setAsked(true)}><TrashIcon size={16} />Remove</Button> }]} />
    </SettingSection>
    <ConfirmDialog title={`Remove ${project.name}?`} open={asked} confirm="Remove project" onCancel={() => setAsked(false)}
      onConfirm={() => {
        setAsked(false);
        remove.mutate(project.id, { onSuccess: () => {
          // Main drops the project's overrides with it.
          void cache.invalidateQueries({ queryKey: preferencesOptions.queryKey });
          onBack();
        } });
      }}
      description="Its threads are kept without a project. Folders are not touched." />
  </>;
}
