import { useEffect, useRef, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useNavigate } from '@tanstack/react-router';
import {
  Button, CircleXIcon, ComposeIcon, FileTextIcon, FolderIcon, GlobeIcon, HandIcon, ListChecksIcon, SlidersIcon, TerminalIcon, WrenchIcon,
} from '@yokai/ui';
import { SlashMenuChoices } from '@yokai/ui';
import type { SlashMenuChoice, SlashMenuGroup, SlashMenuItem } from '@yokai/ui';
import { agentProviderNames, isExternalAgent } from '@yokai/workbench-contract';
import type { AgentCommand, AgentModelSettings, AgentProvider, ProjectSkill } from '@yokai/workbench-contract';
import { paths } from '../../../config/constants';
import { workbenchClient } from '../../../platform/client';
import { useRunCommand } from '../../command-palette';
import { projectFolderLabel } from '../../projects/project-folder-label';
import { useWorkbench } from '../../workbench';
import { useHint } from '../../shortcuts';
import { useAgentCommands } from '../data/agent-queries';
import type { AgentChoices } from '../data/model-choices';
import { slashModels, slashSetting } from '../data/slash-models';
import type { SlashSetting } from '../data/slash-models';
import { useSessionPreview } from '../preview-state';
import { accessOptions } from './access-select';
import type { AccessChoice } from './access-select';
import { SkillCard } from './slash-cards';

export interface SlashContext {
  projectId?: string;
  /** The agent a message would go to, when it can be reached. */
  agent?: AgentProvider;
  /** Commands the thread's agent has reported. */
  agentCommands?: AgentCommand[];
  /** The open thread, when it can be deleted now. */
  deletableSessionId?: string;
  canChooseModel?: boolean;
  /** What `/model` can pick in one step. Without it, `/model` opens the picker. */
  models?: { groups: readonly AgentChoices[]; value: string; settings?: AgentModelSettings; onChoose(value: string, settings?: AgentModelSettings): void };
  /** What the agent may do without asking. */
  access?: AccessChoice;
  /** Plan mode, for an agent that can plan first. */
  plan?: { active: boolean; onChange(active: boolean): void };
  canChooseProject?: boolean;
}

/** Gathers what `/` offers in a composer, and what choosing each command does. */
export function useSlashCommands({ projectId, agent, agentCommands: reported, deletableSessionId, canChooseModel, models, access, plan, canChooseProject, draft, limit, onDraft, openModel, openAccess, openProject }: SlashContext & {
  draft: string;
  limit: number;
  onDraft(value: string): void;
  openModel(): void;
  openAccess(): void;
  openProject(): void;
}) {
  const navigate = useNavigate();
  const desktop = workbenchClient.mode === 'desktop';
  const { data } = useWorkbench();
  const command = useRunCommand();
  const operation = useRef<AbortController | undefined>(undefined);
  const setDeleteRequest = useSessionPreview((state) => state.setDeleteRequest);
  const [open, setOpen] = useState(false);
  const [problem, setProblem] = useState<string>();
  // Read after an await, when the draft may have moved on.
  const latestDraft = useRef(draft);
  useEffect(() => { latestDraft.current = draft; }, [draft]);
  const skills = useQuery({
    queryKey: ['projects', projectId, 'skills'], enabled: desktop && open && Boolean(projectId), retry: false,
    queryFn: ({ signal }) => workbenchClient.projects.listSkills(projectId!, { signal }),
  });

  const keys = {
    new: useHint('thread.new').text, model: useHint('composer.model').text,
    project: useHint('composer.project').text, delete: useHint('thread.delete').text,
  };
  const external = agent && isExternalAgent(agent) ? agent : undefined;
  // Without a thread's own list, ask the agent once the menu is wanted.
  const offered = useAgentCommands(external, projectId, desktop && open && !reported);
  const agentCommands = reported ?? offered.data ?? [];

  async function insertSkill({ folder, name }: ProjectSkill) {
    setProblem(undefined);
    try {
      const text = await workbenchClient.projects.readSkill({ projectId: projectId!, folderId: folder.id, name });
      const rest = latestDraft.current.trim();
      const next = rest ? rest + '\n\n' + text : text;
      if (next.length > limit) setProblem(`The skill and draft exceed the ${limit.toLocaleString()} character limit.`);
      else onDraft(next);
    } catch (error) {
      setProblem(error instanceof Error ? error.message : 'The skill could not be read.');
    }
  }

  function runExtensionCommand(id: string) {
    if (operation.current) return;
    const controller = new AbortController();
    operation.current = controller;
    command.mutate({ id, signal: controller.signal }, { onSettled: () => { operation.current = undefined; } });
  }

  const modelChoices = models ? slashModels(models.groups, models.value) : [];
  const effort = models && canChooseModel ? slashSetting(models.groups, models.value, 'effort', models.settings) : undefined;
  const context = models && canChooseModel ? slashSetting(models.groups, models.value, 'contextLength', models.settings) : undefined;
  /** A row for one setting, whose card applies a level straight away and keeps the others. */
  function settingItem(kind: 'effort' | 'contextLength', title: string, description: string, setting: SlashSetting): SlashMenuItem {
    return {
      id: kind, name: kind === 'effort' ? 'effort' : 'context', title, description, icon: <SlidersIcon size={14} />, run: openModel,
      current: setting.options.find(({ id }) => id === setting.selected)?.name,
      card: <SlashMenuChoices choices={setting.options.map(({ id, name, recommended }) => ({
        id, name: recommended ? `${name} · Recommended` : name, selected: id === setting.selected,
        run: () => models!.onChoose(setting.value, {
          ...(models!.settings?.effort && { effort: models!.settings.effort }),
          ...(models!.settings?.contextLength && { contextLength: models!.settings.contextLength }),
          [kind]: id,
        }),
      }))} />,
    };
  }
  const projectSkills = projectId ? skills.data?.skills ?? [] : [];
  const skillId = (skill: ProjectSkill) => `skill:${skill.folder.id}:${skill.name}`;
  const skillItem = (skill: ProjectSkill, card = false): SlashMenuItem => ({
    id: skillId(skill), name: skill.name, source: projectFolderLabel(skill.folder), icon: <FileTextIcon size={14} />,
    card: card && projectId ? <SkillCard projectId={projectId} skill={skill} /> : undefined,
    run: () => { void insertSkill(skill); },
  });
  const agentItems: SlashMenuItem[] = agentCommands.map(({ name, description }) => ({
    id: 'agent:' + name, name, description, icon: <TerminalIcon size={14} />,
  }));
  const levels = access && accessOptions(access.asks);
  const threadItems: SlashMenuItem[] = [
    { id: 'model', name: 'model', title: 'Model', shortcut: keys.model, description: 'Choose agent and model', icon: <WrenchIcon size={14} />, run: openModel,
      current: modelChoices.find(({ selected }) => selected)?.label,
      card: models && modelChoices.length ? <SlashMenuChoices footer="Enter opens the full model picker"
        choices={modelChoices.map(({ value, label, provider, selected }) => ({
          id: value, name: label, group: provider, selected, run: () => models.onChoose(value),
        }))} /> : undefined },
    ...(effort ? [settingItem('effort', 'Effort', 'Choose how hard the model thinks', effort)] : []),
    ...(context ? [settingItem('contextLength', 'Context', 'Choose how much the model reads', context)] : []),
    ...(access && levels ? [{
      id: 'access', name: 'access', title: 'Access', description: 'Choose what the agent may do without asking', icon: <HandIcon size={14} />, run: openAccess,
      current: levels.find(({ value }) => value === access.value)?.label,
      card: <SlashMenuChoices detail={({ id }) => <p className="m-0 text-caption text-muted">{levels.find(({ value }) => value === id)?.detail}</p>}
        choices={levels.map(({ value, label }) => ({ id: value, name: label, selected: value === access.value, run: () => access.onChange(value) }))} />,
    }] : []),
    ...(plan ? [{
      id: 'plan', name: 'plan', title: 'Plan mode', description: 'Plan first, change nothing', icon: <ListChecksIcon size={14} />, run: () => plan.onChange(!plan.active),
      current: plan.active ? 'On' : 'Off',
      card: <SlashMenuChoices choices={[
        { id: 'off', name: 'Off', selected: !plan.active, run: () => plan.onChange(false) },
        { id: 'on', name: 'On', selected: plan.active, run: () => plan.onChange(true) },
      ]} />,
    }] : []),
    { id: 'project', name: 'project', title: 'Project', shortcut: keys.project, description: 'Choose a project', icon: <FolderIcon size={14} />, run: openProject },
    { id: 'new', name: 'new', title: 'New thread', shortcut: keys.new, description: 'Start a new thread', icon: <ComposeIcon size={14} />,
      run: () => { void navigate({ to: paths.home, search: { session: 'new', project: projectId } }); } },
    { id: 'delete', name: 'delete', title: 'Delete thread', shortcut: keys.delete, description: 'Delete this thread', icon: <CircleXIcon size={14} />,
      run: () => setDeleteRequest(deletableSessionId!) },
  ].filter(({ id }) => id === 'new' || id === 'effort' || id === 'context' || id === 'access' || id === 'plan' || (id === 'model' && canChooseModel) || (id === 'project' && canChooseProject) || (id === 'delete' && deletableSessionId));
  const extensionItems: SlashMenuItem[] = (desktop ? data?.commands ?? [] : []).map((item) => ({
    // Typed the way it is read: "Say hello" is `/say-hello`.
    id: 'extension:' + item.id, name: item.title.trim().toLowerCase().replace(/\s+/g, '-'), title: item.title,
    source: data?.extensions.find(({ id }) => item.id.startsWith(id + '.'))?.name,
    icon: <GlobeIcon size={14} />, run: () => runExtensionCommand(item.id),
  }));

  const groups: SlashMenuGroup[] = [
    { label: 'Skills', items: projectSkills.map((skill) => skillItem(skill)) },
    { label: 'Agent commands', items: agentItems },
    { label: 'Thread', items: threadItems },
    { label: 'Extensions', items: extensionItems },
  ];
  const skillChoices: SlashMenuChoice[] = projectSkills.map((skill) => ({ id: skillId(skill), name: skill.name, run: () => { void insertSkill(skill); } }));
  const commandChoices: SlashMenuChoice[] = agentCommands.map(({ name, description }) => ({ id: 'agent:' + name, name, description }));
  const overview: SlashMenuGroup[] = [
    { label: 'Skills', items: [
      ...projectSkills.slice(0, 3).map((skill) => skillItem(skill, true)),
      ...(projectSkills.length > 3 ? [{
        id: 'all-skills', name: 'all-skills', title: 'All skills', browse: 'Skills', icon: <FileTextIcon size={14} />,
        card: <SlashMenuChoices choices={skillChoices} detail={({ id }) => {
          const skill = projectSkills.find((candidate) => skillId(candidate) === id);
          return skill && projectId ? <SkillCard projectId={projectId} skill={skill} /> : null;
        }} />,
      }] : []),
    ] },
    { items: [...threadItems, ...extensionItems] },
    { items: agentCommands.length ? [{
      id: 'all-commands', name: 'all-commands', title: 'All commands', browse: 'Agent commands', icon: <TerminalIcon size={14} />,
      card: <SlashMenuChoices choices={commandChoices} detail={({ description }) => <p className="m-0 text-caption text-muted">{description ?? 'No description.'}</p>} />,
    }] : [] },
  ];

  const commandStatus = external && desktop && !reported && (offered.isPending
    ? `Loading ${agentProviderNames[external]} commands…` : offered.error?.message);
  const skillStatus = projectId && desktop && (skills.isPending ? 'Looking for project skills…'
    : skills.error ? skills.error.message : skills.data?.limited ? 'Showing a limited set of project skills.' : undefined);
  const status = [commandStatus, skillStatus].filter(Boolean).join(' ');
  const notice = problem ?? command.error?.message ?? command.data?.message;
  const feedback = (notice || command.isPending) && <div role={problem || command.error ? 'alert' : 'status'}
    className="flex items-center justify-between gap-2 px-2 pb-1.5 text-xs text-muted">
    <span className="min-w-0 wrap-anywhere">{command.isPending ? 'Running command…' : notice}</span>
    {command.isPending
      ? <Button variant="ghost" onClick={() => operation.current?.abort()}>Cancel</Button>
      : <Button variant="ghost" onClick={() => { setProblem(undefined); command.reset(); }}>Dismiss</Button>}
  </div>;

  return { open, groups, overview, status: status || undefined, feedback, onOpenChange: setOpen };
}
