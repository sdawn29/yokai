import { useEffect, useRef, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useNavigate } from '@tanstack/react-router';
import {
  Button, CircleXIcon, ComposeIcon, FileTextIcon, FolderIcon, GlobeIcon, TerminalIcon, WrenchIcon,
} from '@yokai/ui';
import type { SlashMenuGroup } from '@yokai/ui';
import { agentProviderNames, isExternalAgent } from '@yokai/workbench-contract';
import type { AgentCommand, AgentProvider, ProjectSkill } from '@yokai/workbench-contract';
import { paths } from '../../../config/constants';
import { workbenchClient } from '../../../platform/client';
import { useRunCommand } from '../../command-palette';
import { projectFolderLabel } from '../../projects/project-folder-label';
import { useWorkbench } from '../../workbench';
import { useHint } from '../../shortcuts';
import { useAgentCommands } from '../data/agent-queries';
import { useSessionPreview } from '../preview-state';

export interface SlashContext {
  projectId?: string;
  /** The agent a message would go to, when it can be reached. */
  agent?: AgentProvider;
  /** Commands the thread's agent has reported. */
  agentCommands?: AgentCommand[];
  /** The open thread, when it can be deleted now. */
  deletableSessionId?: string;
  canChooseModel?: boolean;
  canChooseProject?: boolean;
}

/** Gathers what `/` offers in a composer, and what choosing each command does. */
export function useSlashCommands({ projectId, agent, agentCommands: reported, deletableSessionId, canChooseModel, canChooseProject, draft, limit, onDraft, openModel, openProject }: SlashContext & {
  draft: string;
  limit: number;
  onDraft(value: string): void;
  openModel(): void;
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

  const groups: SlashMenuGroup[] = [
    { label: 'Skills', items: (projectId ? skills.data?.skills ?? [] : []).map((skill) => ({
      id: `skill:${skill.folder.id}:${skill.name}`, name: skill.name, source: projectFolderLabel(skill.folder),
      icon: <FileTextIcon size={14} />, run: () => { void insertSkill(skill); },
    })) },
    { label: 'Agent commands', items: agentCommands.map(({ name, description }) => ({
      id: 'agent:' + name, name, description, icon: <TerminalIcon size={14} />,
    })) },
    { label: 'Thread', items: [
      { id: 'new', name: 'new', shortcut: keys.new, description: 'Start a new thread', icon: <ComposeIcon size={14} />,
        run: () => { void navigate({ to: paths.home, search: { session: 'new', project: projectId } }); } },
      ...(canChooseModel ? [{ id: 'model', name: 'model', shortcut: keys.model, description: 'Choose agent and model', icon: <WrenchIcon size={14} />, run: openModel }] : []),
      ...(canChooseProject ? [{ id: 'project', name: 'project', shortcut: keys.project, description: 'Choose a project', icon: <FolderIcon size={14} />, run: openProject }] : []),
      ...(deletableSessionId ? [{ id: 'delete', name: 'delete', shortcut: keys.delete, description: 'Delete this thread', icon: <CircleXIcon size={14} />,
        run: () => setDeleteRequest(deletableSessionId) }] : []),
    ] },
    { label: 'Extensions', items: (desktop ? data?.commands ?? [] : []).map((item) => ({
      // Typed the way it is read: "Say hello" is `/say-hello`.
      id: 'extension:' + item.id, name: item.title.trim().toLowerCase().replace(/\s+/g, '-'),
      source: data?.extensions.find(({ id }) => item.id.startsWith(id + '.'))?.name,
      icon: <GlobeIcon size={14} />, run: () => runExtensionCommand(item.id),
    })) },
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

  return { open, groups, status: status || undefined, feedback, onOpenChange: setOpen };
}
