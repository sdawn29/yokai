import { useEffect, useRef, useState } from 'react';
import type { KeyboardEvent } from 'react';
import { useNavigate } from '@tanstack/react-router';
import { BaseButton, Button, ComposeIcon, Keycaps, LaptopIcon, Modal, PlusIcon, Notice, Tooltip, WorktreeIcon } from '@yokai/ui';
import type { WhereView } from '@yokai/ui';
import { NewProjectDialog } from '../../projects';
import { agentLimits, isExternalAgent, agentProviderNames, YokaiError } from '@yokai/workbench-contract';
import type { AccessLevel, AgentModelSettings, AgentProvider, NativeModels, Project } from '@yokai/workbench-contract';
import { paths } from '../../../config/constants';
import { useLayout } from '../../../app/layout-state';
import { usePreferences } from '../../../app/preferences';
import { remote as fromDevice, usePhone, workbenchClient } from '../../../platform/client';
import { useAgentSnapshot } from '../data/agent-queries';
import { useMachineProject } from '../data/machine-queries';
import { WatchingYokaiMark } from '../../../app/yokai-mark';
import { useCreateAgentSession } from '../data/agent-mutations';
import { findModelChoice, useModelChoices } from '../data/model-choices';
import { useSessionPreview } from '../preview-state';
import { catalogAsks } from './access-select';
import { ModelPicker } from './model-picker';
import { catalogFacts, machineFacts } from './composer-status';
import type { Fact } from './composer-status';
import { copies, useRepositories } from './git/use-git';
import { WhereSetup } from './git/where-control';
import type { SummaryStart } from './summary-panel';
import { SessionComposer } from './session-composer';
import { OpenWork } from './open-work';
import { fieldEnd } from './composer-lines';
import { promptHistory } from '../data/prompt-history';
import type { OpenItem } from '../data/open-work';
import { useOpenWork } from '../data/use-open-work';
import { useHint, useShortcut } from '../../shortcuts';

const noProject = 'standalone';

export function NewThread({ onCreated, onStart, projects, projectId, draftAgent, grokAvailable, codexAvailable, claudeAvailable, cursorAvailable, nativeModels, loading }: {
  onCreated(id: string): void;
  /** What the thread would start with, for the Summary card. */
  onStart(start: SummaryStart): void;
  projects: Project[];
  projectId?: string;
  draftAgent?: AgentProvider;
  grokAvailable: boolean;
  codexAvailable: boolean;
  claudeAvailable: boolean;
  cursorAvailable: boolean;
  nativeModels?: NativeModels;
  loading: boolean;
}) {
  const phone = usePhone();
  const navigate = useNavigate();
  const create = useCreateAgentSession();
  const creating = useRef<AbortController>(undefined);
  const draft = useSessionPreview((state) => state.drafts.new ?? '');
  const setDraft = useSessionPreview((state) => state.setDraft);
  const clearDraft = useSessionPreview((state) => state.clearSentDraft);
  const attachments = useSessionPreview((state) => state.attachments.new);
  const setAttachments = useSessionPreview((state) => state.setAttachments);
  const [selectedModel, setSelectedModel] = useState<{ value: string; settings?: AgentModelSettings }>();
  const [configuringModel, setConfiguringModel] = useState(false);
  const planning = useSessionPreview((state) => state.planning.new);
  const setPlanning = useSessionPreview((state) => state.setPlanning);
  const asking = useSessionPreview((state) => state.asking);
  const setAsking = useSessionPreview((state) => state.setAsking);
  const [chosenAccess, setAccess] = useState<AccessLevel>();
  const preferences = usePreferences();
  const overrides = projectId ? preferences.projects[projectId] : undefined;
  const access = chosenAccess ?? overrides?.access ?? preferences.access;
  const lastAgent = useLayout((state) => state.lastAgent);
  const lastProject = useLayout((state) => state.lastProject);
  const startProject = preferences.newThreadProject === 'last' ? lastProject
    : preferences.newThreadProject === 'none' ? undefined : preferences.newThreadProject;
  // Only a draft opened with no project takes the preferred one. Choosing No project afterwards stays.
  const [takesProject, setTakesProject] = useState(!projectId);
  useEffect(() => {
    if (!takesProject || loading) return;
    setTakesProject(false);
    if (!projectId && projects.some(({ id }) => id === startProject)) {
      void navigate({ to: paths.home, search: { session: 'new', project: startProject, agent: draftAgent }, replace: true });
    }
  }, [takesProject, loading, projectId, projects, startProject, draftAgent, navigate]);
  const [where, setWhere] = useState<WhereView>();
  const [adding, setAdding] = useState(false);
  const [runIn = preferences.runIn, setRunIn] = useState<'local' | 'worktree'>();
  const project = projects.find(({ id }) => id === projectId);
  const snapshot = useAgentSnapshot().data;
  const machines = snapshot?.machines ?? [];
  const sessions = snapshot?.sessions ?? [];
  const [machineId, setMachineId] = useState<string>();
  const machine = machines.find(({ id }) => id === machineId);
  const connected = machine?.state === 'connected';
  const { found, clone } = useMachineProject(machine?.id, project?.id, connected);
  const [cloning, setCloning] = useState(false);
  // The other Mac has to be there, and have the project.
  const ready = !machine || connected && (!project || found.data?.state === 'found');
  const agentsThere = machine ?? { grokAvailable, codexAvailable, claudeAvailable, cursorAvailable };
  const { groups, catalogs, agentCatalogs } = useModelChoices({
    grokAvailable: agentsThere.grokAvailable, codexAvailable: agentsThere.codexAvailable, claudeAvailable: agentsThere.claudeAvailable,
    cursorAvailable: agentsThere.cursorAvailable, nativeModels: machine ? undefined : nativeModels, projectId, machineId: machine?.id,
    enabled: (!projectId || Boolean(project)) && ready,
  });
  const wantedAgent = draftAgent ?? overrides?.agent ?? (preferences.agent === 'last' ? lastAgent : preferences.agent);
  const defaultGroup = groups.find(({ provider }) => provider === wantedAgent) ?? groups[0];
  const defaultAgent = defaultGroup?.provider ?? 'mock';
  const preferred = isExternalAgent(defaultAgent) ? preferences.models[defaultAgent] : undefined;
  const preferredItem = preferred && defaultGroup?.items.find(({ modelId }) => modelId === preferred.modelId);
  const preferredApplies = preferred && (preferredItem || isExternalAgent(defaultAgent) && agentCatalogs[defaultAgent]?.current === preferred.modelId);
  const choice = selectedModel?.value ?? preferredItem?.value ?? defaultAgent;
  const chosenSettings = selectedModel ? selectedModel.settings
    : preferredApplies && preferred.effort ? { effort: preferred.effort } : undefined;
  const selection = findModelChoice(groups, choice);
  const startProvider = loading ? undefined : selection?.provider;
  const startModel = groups.find(({ provider }) => provider === selection?.provider)?.items.find(({ value }) => value === choice);
  const model = startModel?.modelId && startModel.label;
  const machineState = machine?.state;
  const machineName = machine?.name;
  useEffect(() => onStart({
    provider: startProvider, model, ...(machineId && machineName !== undefined && machineState && { machine: { id: machineId, name: machineName, state: machineState } }),
  }), [onStart, startProvider, model, machineId, machineName, machineState]);
  const external = selection && isExternalAgent(selection.provider) ? selection.provider : undefined;
  const catalog = external && agentCatalogs[external];
  // An agent that cannot list its models there is most often signed out.
  const failed = machine && external ? catalogs[agentProviderNames[external]]?.error?.message : undefined;
  const noAgent = Boolean(machine && connected && !selection);
  const canPlan = external === 'codex' ? Boolean(catalog?.supportsPlanMode) : catalog?.planMode !== undefined;
  const plans = planning ?? (canPlan && (overrides?.planMode ?? preferences.planMode));
  const planMode = external === 'codex' && plans;
  // Only a repository with a commit can be checked out a second time.
  const repositories = useRepositories({ kind: 'project', projectId: projectId ?? '' }, undefined, Boolean(project)).data;
  const copied = repositories?.filter(copies) ?? [];
  const loose = repositories?.filter((entry) => !copies(entry)) ?? [];
  const uncommitted = copied.reduce((total, { changes }) => total + changes, 0);
  const canBranchOff = Boolean(!machine && project && external && copied.length);
  const worktree = canBranchOff && runIn === 'worktree';
  const disabled = Boolean(planMode && !canPlan) || loading || create.isPending || !selection || Boolean(projectId && !project)
    || !ready || Boolean(failed);
  const planSwitch = external && (canPlan || planMode) ? { active: Boolean(plans) && !asking, onChange: (value: boolean) => { setPlanning('new', value); if (value) setAsking(false); } } : undefined;
  const askSwitch = external && catalog?.askMode !== undefined
    ? { active: asking, onChange: (value: boolean) => { setAsking(value); if (value) setPlanning('new', false); } } : undefined;
  const accessChoice = external && !loading
    ? { value: access, asks: catalogAsks(catalog, selection?.modelId), disabled: create.isPending, onChange: setAccess } : undefined;

  const page = useRef<HTMLDivElement>(null);
  const field = () => page.current?.querySelector<HTMLElement>('.composer-field');
  const writing = Boolean(draft.trim() || attachments?.length);
  // Another Mac's folders are not the ones read here, and a phone keeps its page to the message.
  const open = useOpenWork({ projects, sessions, projectId, enabled: !loading && !phone && !machine });
  // What threads here began with, oldest first, as the history takes them.
  const prompts = promptHistory(sessions.filter((session) => session.projectId === projectId && !session.machine && session.turns[0])
    .map(({ turns }) => turns[0]!).sort((a, b) => (a.startedAt ?? 0) - (b.startedAt ?? 0)));
  // Sent without leaving this page, which is then ready for the next one.
  const [started, setStarted] = useState<{ id: string; prompt: string }>();
  const staying = useRef(false);
  const anotherHint = useHint('composer.startAnother');
  const startsAnother = writing && !disabled && !configuringModel;
  function startAnother() {
    staying.current = true;
    // The box has the last word on whether it can be sent, and answers at once.
    page.current?.querySelector<HTMLFormElement>('.composer-form')?.requestSubmit();
    staying.current = false;
  }
  useShortcut('composer.startAnother', startsAnother ? startAnother : undefined);

  const facts: Fact[] = [
    ...(create.isPending && worktree ? [{ id: 'worktree', tone: 'busy' as const, text: project?.environment ? 'Setting up worktree' : 'Creating worktree',
      actions: [{ label: 'Cancel', name: 'Cancel new thread', run: () => creating.current?.abort() }] }] : []),
    ...(create.error && !(create.error instanceof YokaiError && create.error.code === 'CANCELLED') ? [{ id: 'create', tone: 'danger' as const, text: create.error.message }] : []),
    ...machineFacts(machine),
    ...(started ? [{ id: 'started', tone: 'info' as const, name: 'Started', text: sessions.find(({ id }) => id === started.id)?.title ?? started.prompt,
      actions: [{ label: 'Open', name: 'Open the started thread', run: () => { void navigate({ to: paths.home, search: { session: started.id } }); } }],
      remove: { label: 'Dismiss', run: () => { setStarted(undefined); field()?.focus(); } } }] : []),
    ...(machine && connected ? [
      ...(project && found.data?.state === 'missing' ? [clone.isPending
        ? { id: 'clone', tone: 'busy' as const, text: `Cloning ${project.name} to ${machine.name}` }
        : { id: 'clone', tone: 'info' as const, text: `${project.name} is not on ${machine.name} yet.`,
          actions: [{ label: 'Clone', name: `Clone to ${machine.name}`, run: () => { clone.reset(); setCloning(true); } }] }] : []),
      ...(project && found.data?.state === 'unmatched' ? [{ id: 'unmatched', tone: 'caution' as const, text: `${project.name} has no Git remote, so ${machine.name} cannot be matched to it.` }] : []),
      ...(found.error ? [{ id: 'found', tone: 'danger' as const, text: found.error.message }] : []),
      ...(failed ? [{ id: 'failed', tone: 'caution' as const, text: `${machine.name}: ${failed}` }] : []),
      ...(noAgent && ready ? [{ id: 'agents', tone: 'caution' as const, text: `No agent is ready on ${machine.name}. Install and sign in to one there.` }] : []),
    ] : []),
    ...(!loading && projectId && !project ? [{ id: 'project', tone: 'caution' as const, text: 'This project is no longer available.',
      actions: [{ label: 'Choose project', run: () => setWhere('project') }] }] : []),
    // Only the folders a worktree cannot protect are worth a line. The rest is in the list of folders.
    ...(worktree && loose.length && !create.isPending ? [{ id: 'loose', tone: 'caution' as const,
      text: `${loose.length > 2 ? `${loose.length} folders` : loose.map(({ name }) => name).join(' and ')} ${loose.length === 1 ? 'has' : 'have'} no ${loose.some(({ repository }) => repository) ? 'commits' : 'Git'}, so ${loose.length === 1 ? 'it is' : 'they are'} edited in place.` }] : []),
    ...(planMode && !canPlan ? [{ id: 'plan', tone: 'caution' as const, text: 'Plan mode is unavailable. Turn it off to send a regular message.' }] : []),
    ...(machine ? [] : catalogFacts(catalogs)),
    ...(!selection && !machine && !loading ? [{ id: 'model', tone: 'info' as const, text: groups.length ? 'Choose an available model for this project.' : 'Set up an agent to start.',
      ...(!groups.length && { actions: [{ label: 'Set up', run: () => { void navigate({ to: paths.settings, search: { panel: 'providers' } }); } }] }) }] : []),
  ];

  function choosePlace(value: string) {
    if (value === 'add') return void navigate({ to: paths.settings, search: { panel: 'devices' } });
    const other = machines.find(({ id }) => id === value);
    // A model or mode of one machine means nothing on another.
    if (other?.id !== machineId) { setSelectedModel(undefined); setPlanning('new', undefined); setAsking(false); }
    setMachineId(other?.id);
    setRunIn(value === 'worktree' ? 'worktree' : 'local');
  }

  function setProject(project?: string) {
    setPlanning('new', undefined);
    setAsking(false);
    setRunIn(undefined);
    // A level chosen for one project is not carried into another.
    setAccess(undefined);
    setTakesProject(false);
    if (selectedModel?.settings) setSelectedModel({ value: selectedModel.value });
    void navigate({ to: paths.home, search: { session: 'new', project, agent: draftAgent }, replace: true });
  }

  function chooseModel(value: string, settings?: AgentModelSettings) {
    if (findModelChoice(groups, value)?.provider !== selection?.provider) {
      setPlanning('new', undefined);
      setAsking(false);
    }
    setSelectedModel({ value, settings });
  }

  function pickUp(item: OpenItem) {
    if (item.kind === 'thread') return void navigate({ to: paths.home, search: { session: item.sessionId } });
    if (item.project && item.project.id !== projectId) setProject(item.project.id);
    // A new worktree has none of what is meant.
    setRunIn('local');
    setDraft('new', item.prompt);
    requestAnimationFrame(() => { const input = field(); if (input) fieldEnd(input); });
  }

  /** Down goes from the empty box into the list, and Up from its top back. */
  function moveThrough(event: KeyboardEvent) {
    if (writing || event.key !== 'ArrowDown' && event.key !== 'ArrowUp' || event.shiftKey || event.altKey || event.ctrlKey || event.metaKey) return;
    const rows = [...page.current?.querySelectorAll<HTMLElement>('[data-open-work]') ?? []];
    const at = rows.indexOf(event.target as HTMLElement);
    const inField = event.target instanceof Element && Boolean(event.target.closest('.composer-field'));
    if (!rows.length || at < 0 && !(inField && event.key === 'ArrowDown')) return;
    event.preventDefault();
    event.stopPropagation();
    if (at === 0 && event.key === 'ArrowUp') field()?.focus();
    else rows[at + (event.key === 'ArrowDown' ? 1 : -1)]?.focus();
  }

  function send() {
    if (disabled || !selection || configuringModel) return;
    const stay = staying.current;
    const firstPrompt = draft.trim();
    const sessionPlans = Boolean(planSwitch?.active && external !== 'codex');
    const settings = { ...chosenSettings, ...(sessionPlans && { planMode: true }), ...(askSwitch?.active && { askMode: true }) };
    const files = attachments?.length ? attachments : undefined;
    creating.current = new AbortController();
    create.mutate({
      signal: creating.current.signal, ...selection, ...(planMode && { planMode: true }), ...(external && access !== 'ask' && { access }), firstPrompt: firstPrompt || (files ? '' : undefined), ...(files && { attachments: files }), ...(Object.keys(settings).length && { modelSettings: settings }), ...(project ? { projectId: project.id } : {}), ...(worktree && { worktree: true as const }), ...(machine && { machineId: machine.id }),
    }, {
      onSuccess: (id) => {
        if (!id) return;
        if (!stay) onCreated(id);
        useLayout.getState().setLastStart(selection.provider, project?.id);
        setPlanning('new', undefined);
        setAsking(false);
        clearDraft('new', firstPrompt);
        if (files) setAttachments('new', (items) => items.filter((item) => !files.includes(item)));
        if (stay) {
          setStarted({ id, prompt: firstPrompt || files?.[0]?.name || 'New thread' });
          // Chosen for that thread alone, so a level that asks less is not carried into the next.
          setAccess(undefined);
          return;
        }
        // Tabs opened beside the draft stay open in the thread it became.
        const tabs = useLayout.getState().utilityTabs;
        if (tabs.length) void workbenchClient.agents.setWorkspaceFilesState({ sessionId: id, tabs }).catch(() => undefined);
        void navigate({ to: paths.home, search: { session: id }, replace: true });
      },
    });
  }

  const heading = project && !phone ? `What’s next in ${project.name}?` : !loading && !groups.length && !projects.length ? 'Welcome to Yokai' : 'What’s next?';
  return <div ref={page} className="contents" onKeyDownCapture={moveThrough}>
    {/* The box keeps its place on the page, and grows only downwards. */}
    <div className={`welcome-mark flex min-h-28 flex-col items-center justify-end gap-2 px-4 pb-6 text-center ${phone ? 'flex-1' : 'h-[32%] shrink-0'}`}>
      <WatchingYokaiMark size={phone ? 88 : 40} />
      <h2 className="ui-page-title wrap-anywhere">{heading}</h2>
    </div>
    <SessionComposer attachments={{
        items: attachments ?? [], onChange: (change) => setAttachments('new', change),
        ...(selection && !isExternalAgent(selection.provider) && { refusedBy: agentProviderNames[selection.provider] }),
      }} slash={{ projectId: machine ? undefined : project?.id, agent: disabled || machine ? undefined : selection?.provider, canChooseProject: !loading && !create.isPending,
        canChooseModel: !loading && !create.isPending, models: { groups, value: choice, settings: chosenSettings, onChoose: chooseModel } }}
      access={accessChoice}
      plan={planSwitch && { ...planSwitch, disabled: loading || create.isPending || configuringModel }}
      ask={askSwitch && { ...askSwitch, disabled: loading || create.isPending || configuringModel }}
      files={project && !machine ? { kind: 'project', projectId: project.id } : undefined}
      draft={draft} onDraft={(value) => setDraft('new', value)} onSend={send}
      disabled={disabled || configuringModel} limit={agentLimits.prompt} placeholder={askSwitch?.active ? "Ask about the code" : planSwitch?.active ? "Describe what to plan" : "Describe a task"} focusOnMount={!phone}
      facts={facts} history={prompts} onStartAnother={startsAnother ? startAnother : undefined} sending={create.isPending} openProject={() => setWhere('project')}
      where={startsAnother && !phone && <Tooltip text="Start it and stay here"><BaseButton type="button" aria-label="Start and write another" aria-keyshortcuts={anotherHint.aria}
        className="ui-chip ui-press shrink-0 hover:bg-raised hover:text-ink" onClick={startAnother}>
        <ComposeIcon size={16} /><span className="ui-chip-words">Start and write another</span>{anotherHint.text && <Keycaps keys={anotherHint.text} className="key-hint" />}
      </BaseButton></Tooltip>}
      setup={<WhereSetup scope={project && !machine ? { kind: 'project', projectId: project.id } : undefined} view={where} onView={setWhere}
        worktree={worktree} machine={machine?.name} disabled={loading || create.isPending}
        project={{ name: project?.name ?? (projectId ? 'Unavailable project' : 'No project'), projects, value: projectId, onChoose: setProject,
          onCreate: fromDevice ? undefined : () => setAdding(true) }}
        places={fromDevice || !project && !machines.length ? undefined : { onChoose: choosePlace, items: [
          { value: 'local', label: 'Local', detail: 'Edits your files', icon: <LaptopIcon size={16} />, current: !machine && !worktree },
          ...(!machine && canBranchOff ? [{ value: 'worktree', label: 'New worktree', icon: <WorktreeIcon size={16} />, current: worktree,
            detail: `A copy on its own branch${uncommitted ? `, without your ${uncommitted} uncommitted ${uncommitted === 1 ? 'file' : 'files'}` : ''}` }] : []),
          ...machines.map(({ id, name, state }) => ({ value: id, label: name, detail: state === 'connected' ? 'Connected' : state === 'offline' ? 'Offline' : 'Not connected',
            icon: <LaptopIcon size={16} />, current: id === machine?.id })),
          { value: 'add', label: 'Add machine', icon: <PlusIcon size={16} /> },
        ] }} />}
      options={<ModelPicker key={`${machine?.id ?? ''}:${projectId ?? noProject}`} scope={projectId && !machine ? { kind: 'project', projectId } : undefined} machineId={machine?.id} disabled={loading || create.isPending}
          value={choice} agents={groups} settings={chosenSettings} onConfigureChange={setConfiguringModel}
          onValueChange={chooseModel} />} />
    {/* It leaves while you write, and keeps its room. */}
    {!phone && <div inert={writing} data-no-scrollbar="" className={`open-work min-h-0 flex-1 overflow-y-auto ${writing ? 'opacity-0' : ''}`}>
      {open.length > 0 && <div className="conversation-column pt-3 pb-6"><OpenWork items={open} named={!projectId} onPick={pickUp} /></div>}
    </div>}
    <NewProjectDialog control={{ open: adding, onClose: () => setAdding(false) }} onCreated={({ id }) => setProject(id)} />
    {machine && project && found.data?.state === 'missing' && <Modal title={`Clone to ${machine.name}`} open={cloning && !clone.isPending} onOpenChange={setCloning}>
      <div className="mt-3 grid gap-3">
        {clone.error ? <Notice title={`${machine.name} couldn’t clone ${project.name}`} detail={clone.error.message}>Sign in to Git on {machine.name}, then try again.</Notice>
          : <p className="text-ui text-muted">{machine.name} clones the repository into {found.data.folder} with its own Git sign-in. Ignored files such as .env are not copied.</p>}
        <p className="font-mono text-xs wrap-anywhere">{found.data.url}</p>
        <div className="flex flex-wrap justify-end gap-2">
          <Button variant="secondary" onClick={() => setCloning(false)}>Cancel</Button>
          <Button variant="primary" onClick={() => clone.mutate({ machineId: machine.id, projectId: project.id })}>{clone.error ? 'Try again' : 'Clone'}</Button>
        </div>
      </div>
    </Modal>}
  </div>;
}
