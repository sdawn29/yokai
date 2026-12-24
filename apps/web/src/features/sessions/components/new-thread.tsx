import { useEffect, useState } from 'react';
import { useNavigate } from '@tanstack/react-router';
import { FolderIcon, Select, Notice } from '@yokai/ui';
import { agentLimits, isExternalAgent, agentProviderNames } from '@yokai/workbench-contract';
import type { AccessLevel, AgentModelSettings, AgentProvider, NativeModels, Project } from '@yokai/workbench-contract';
import { paths } from '../../../config/constants';
import { useLayout } from '../../../app/layout-state';
import { usePreferences } from '../../../app/preferences';
import { usePhone, workbenchClient } from '../../../platform/client';
import { WatchingYokaiMark } from '../../../app/yokai-mark';
import { useCreateAgentSession } from '../data/agent-mutations';
import { findModelChoice, useModelChoices } from '../data/model-choices';
import { useSessionPreview } from '../preview-state';
import { catalogAsks } from './access-select';
import { ModelPicker } from './model-picker';
import { useHint } from '../../shortcuts';
import { ModelCatalogFeedback } from './model-catalog-feedback';
import { ComposerBranch } from './git/composer-branch';
import { SessionComposer } from './session-composer';

const noProject = 'standalone';

export function NewThread({ onCreated, projects, projectId, draftAgent, grokAvailable, codexAvailable, claudeAvailable, cursorAvailable, nativeModels, loading }: {
  onCreated(id: string): void;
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
  const projectHint = useHint('composer.project').text;
  const project = projects.find(({ id }) => id === projectId);
  const { groups, catalogs, agentCatalogs } = useModelChoices({ grokAvailable, codexAvailable, claudeAvailable, cursorAvailable, nativeModels, projectId, enabled: !projectId || Boolean(project) });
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
  const external = selection && isExternalAgent(selection.provider) ? selection.provider : undefined;
  const catalog = external && agentCatalogs[external];
  const canPlan = external === 'codex' ? Boolean(catalog?.supportsPlanMode) : catalog?.planMode !== undefined;
  const plans = planning ?? (canPlan && (overrides?.planMode ?? preferences.planMode));
  const planMode = external === 'codex' && plans;
  const disabled = Boolean(planMode && !canPlan) || loading || create.isPending || !selection || Boolean(projectId && !project);
  const planSwitch = external && (canPlan || planMode) ? { active: Boolean(plans) && !asking, onChange: (value: boolean) => { setPlanning('new', value); if (value) setAsking(false); } } : undefined;
  const askSwitch = external && catalog?.askMode !== undefined
    ? { active: asking, onChange: (value: boolean) => { setAsking(value); if (value) setPlanning('new', false); } } : undefined;
  const accessChoice = external && !loading
    ? { value: access, asks: catalogAsks(catalog, selection?.modelId), disabled: create.isPending, onChange: setAccess } : undefined;

  function setProject(project?: string) {
    setPlanning('new', undefined);
    setAsking(false);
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

  function send() {
    if (disabled || !selection || configuringModel) return;
    const firstPrompt = draft.trim();
    const sessionPlans = Boolean(planSwitch?.active && external !== 'codex');
    const settings = { ...chosenSettings, ...(sessionPlans && { planMode: true }), ...(askSwitch?.active && { askMode: true }) };
    const files = attachments?.length ? attachments : undefined;
    create.mutate({
      ...selection, ...(planMode && { planMode: true }), ...(external && access !== 'ask' && { access }), firstPrompt: firstPrompt || (files ? '' : undefined), ...(files && { attachments: files }), ...(Object.keys(settings).length && { modelSettings: settings }), ...(project ? { projectId: project.id } : {}),
    }, {
      onSuccess: (id) => {
        if (!id) return;
        onCreated(id);
        useLayout.getState().setLastStart(selection.provider, project?.id);
        setPlanning('new', undefined);
        setAsking(false);
        clearDraft('new', firstPrompt);
        if (files) setAttachments('new', (items) => items.filter((item) => !files.includes(item)));
        // Tabs opened beside the draft stay open in the thread it became.
        const tabs = useLayout.getState().utilityTabs;
        if (tabs.length) void workbenchClient.agents.setWorkspaceFilesState({ sessionId: id, tabs }).catch(() => undefined);
        void navigate({ to: paths.home, search: { session: id }, replace: true });
      },
    });
  }

  return <>
    <div className="welcome-mark flex min-h-28 flex-1 flex-col items-center justify-end gap-2 pb-5 px-5 text-center">
      <WatchingYokaiMark size={phone ? 88 : 40} />
      <h2 className="ui-page-title">{phone ? 'What’s next?' : 'Start a conversation'}</h2>
    </div>
    <SessionComposer attachments={{
        items: attachments ?? [], onChange: (change) => setAttachments('new', change),
        ...(selection && !isExternalAgent(selection.provider) && { refusedBy: agentProviderNames[selection.provider] }),
      }} slash={{ projectId: project?.id, agent: disabled ? undefined : selection?.provider, canChooseProject: !loading && !create.isPending,
        canChooseModel: !loading && !create.isPending, models: { groups, value: choice, settings: chosenSettings, onChoose: chooseModel } }}
      access={accessChoice}
      plan={planSwitch && { ...planSwitch, disabled: loading || create.isPending || configuringModel }}
      ask={askSwitch && { ...askSwitch, disabled: loading || create.isPending || configuringModel }}
      files={project && { kind: 'project', projectId: project.id }}
      draft={draft} onDraft={(value) => setDraft('new', value)} onSend={send}
      disabled={disabled || configuringModel} limit={agentLimits.prompt} placeholder={askSwitch?.active ? "Ask about the code" : planSwitch?.active ? "Describe what to plan" : "Describe a task"} focusOnMount={!phone}
      feedback={<>
        {planMode && !canPlan && <p role="status" className="px-2 pb-2 text-xs text-muted">
          Plan mode is unavailable. Turn it off to send a regular message.
        </p>}
        {create.error && <Notice form="line" className="px-2 pb-2">{create.error.message}</Notice>}
        <ModelCatalogFeedback catalogs={catalogs} />
        {!selection && <p role="status" className="px-2 pb-2 text-xs text-muted">Choose an available model for this project.</p>}
        {!loading && projectId && !project &&
          <p role="status" className="px-2 pb-2 text-xs text-muted">Choose an available project or No project.</p>}
      </>}
      context={<><Select label="Project" hint={{ text: 'Choose project', shortcut: projectHint }} variant="outline" value={projectId ?? noProject} disabled={loading || create.isPending}
          icon={<FolderIcon size={16} />} side="top"
          items={[
            { value: noProject, label: 'No project' },
            ...projects.map(({ id, name }) => ({ value: id, label: name })),
            ...(projectId && !project ? [{ value: projectId, label: 'Unavailable project' }] : []),
          ]}
          onValueChange={(value) => setProject(value === noProject ? undefined : value)} />
        {project && <ComposerBranch key={project.id} scope={{ kind: 'project', projectId: project.id }} />}</>}
      options={<ModelPicker key={projectId ?? noProject} scope={projectId ? { kind: 'project', projectId } : undefined} disabled={loading || create.isPending}
          value={choice} agents={groups} settings={chosenSettings} onConfigureChange={setConfiguringModel}
          onValueChange={chooseModel} />} />
    {!phone && <div aria-hidden="true" className="min-h-0 flex-1" />}
  </>;
}
