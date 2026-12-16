import { useState } from 'react';
import { useNavigate } from '@tanstack/react-router';
import { FolderIcon, Select } from '@yokai/ui';
import { agentLimits, isExternalAgent, agentProviderNames } from '@yokai/workbench-contract';
import type { AgentModelSettings, AgentProvider, NativeModels, Project } from '@yokai/workbench-contract';
import { paths } from '../../../config/constants';
import { useLayout } from '../../../app/layout-state';
import { workbenchClient } from '../../../platform/client';
import { WatchingYokaiMark } from '../../../app/yokai-mark';
import { useCreateAgentSession } from '../data/agent-mutations';
import { findModelChoice, useModelChoices } from '../data/model-choices';
import { useSessionPreview } from '../preview-state';
import { ModeSelect } from './mode-select';
import { ModelPicker } from './model-picker';
import { useHint } from '../../shortcuts';
import { ModelCatalogFeedback } from './model-catalog-feedback';
import { SessionComposer } from './session-composer';

const noProject = 'standalone';

export function NewThread({ onCreated, projects, projectId, draftAgent, grokAvailable, codexAvailable, claudeAvailable, nativeModels, loading }: {
  onCreated(id: string): void;
  projects: Project[];
  projectId?: string;
  draftAgent?: AgentProvider;
  grokAvailable: boolean;
  codexAvailable: boolean;
  claudeAvailable: boolean;
  nativeModels?: NativeModels;
  loading: boolean;
}) {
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
  const [mode, setMode] = useState<string>();
  const projectHint = useHint('composer.project').text;
  const project = projects.find(({ id }) => id === projectId);
  const { groups, catalogs, permissionModes } = useModelChoices({ grokAvailable, codexAvailable, claudeAvailable, nativeModels, projectId, enabled: !projectId || Boolean(project) });
  const defaultChoice = groups.find(({ provider }) => provider === draftAgent)?.provider ?? groups[0]?.provider ?? 'mock';
  const choice = selectedModel?.value ?? defaultChoice;
  const selection = findModelChoice(groups, choice);
  const canPlan = selection?.provider === 'codex' && catalogs.Codex.data?.supportsPlanMode;
  const planMode = selection?.provider === 'codex' && planning;
  const disabled = Boolean(planMode && !canPlan) || loading || create.isPending || !selection || Boolean(projectId && !project);
  const modes = selection?.provider === 'claude' || selection?.provider === 'codex' ? permissionModes[selection.provider] : undefined;

  function setProject(project?: string) {
    setPlanning('new', undefined);
    setMode(undefined);
    if (selectedModel?.settings) setSelectedModel({ value: selectedModel.value });
    void navigate({ to: paths.home, search: { session: 'new', project, agent: draftAgent }, replace: true });
  }

  function chooseModel(value: string, settings?: AgentModelSettings) {
    if (findModelChoice(groups, value)?.provider !== selection?.provider) {
      setMode(undefined);
      setPlanning('new', undefined);
    }
    setSelectedModel({ value, settings });
  }

  function send() {
    if (disabled || !selection || configuringModel) return;
    const firstPrompt = draft.trim();
    const settings = { ...selectedModel?.settings, ...(modes && mode && { mode }) };
    const files = attachments?.length ? attachments : undefined;
    create.mutate({
      ...selection, ...(planMode && { planMode: true }), firstPrompt: firstPrompt || (files ? '' : undefined), ...(files && { attachments: files }), ...(Object.keys(settings).length && { modelSettings: settings }), ...(project ? { projectId: project.id } : {}),
    }, {
      onSuccess: (id) => {
        if (!id) return;
        onCreated(id);
        setPlanning('new', undefined);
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
    <div className="welcome-mark flex min-h-28 flex-1 flex-col items-center justify-end gap-2.5 pb-5 px-5 text-center">
      <WatchingYokaiMark />
      <h2 className="ui-page-title">Start a conversation</h2>
    </div>
    <SessionComposer attachments={{
        items: attachments ?? [], onChange: (change) => setAttachments('new', change),
        ...(selection && !isExternalAgent(selection.provider) && { refusedBy: agentProviderNames[selection.provider] }),
      }} slash={{ projectId: project?.id, agent: disabled ? undefined : selection?.provider, canChooseProject: !loading && !create.isPending,
        canChooseModel: !loading && !create.isPending, models: { groups, value: choice, settings: selectedModel?.settings, onChoose: chooseModel },
        mode: modes && !loading && !create.isPending ? { options: modes.options, value: mode ?? modes.current, onChoose: setMode } : undefined,
        plan: (canPlan || planMode) && !loading && !create.isPending && !configuringModel ? { active: Boolean(planMode), onChange: (value) => setPlanning('new', value) } : undefined }}
      draft={draft} onDraft={(value) => setDraft('new', value)} onSend={send}
      disabled={disabled || configuringModel} limit={agentLimits.prompt} placeholder={planMode ? "Describe what to plan…" : "Describe a task…"} focusOnMount
      feedback={<>
        {planMode && !canPlan && <p role="status" className="px-2 pb-1.5 text-xs text-muted">
          Plan mode is unavailable. Turn it off to send a regular message.
        </p>}
        {create.error && <p role="alert" className="px-2 pb-1.5 text-xs">{create.error.message}</p>}
        <ModelCatalogFeedback catalogs={catalogs} />
        {!selection && <p role="status" className="px-2 pb-1.5 text-xs text-muted">Choose an available model for this project.</p>}
        {!loading && projectId && !project &&
          <p role="status" className="px-2 pb-1.5 text-xs text-muted">Choose an available project or No project.</p>}
      </>}
      context={<Select label="Project" hint={{ text: 'Choose project', shortcut: projectHint }} variant="outline" value={projectId ?? noProject} disabled={loading || create.isPending}
          icon={<FolderIcon size={14} />} side="top"
          items={[
            { value: noProject, label: 'No project' },
            ...projects.map(({ id, name }) => ({ value: id, label: name })),
            ...(projectId && !project ? [{ value: projectId, label: 'Unavailable project' }] : []),
          ]}
          onValueChange={(value) => setProject(value === noProject ? undefined : value)} />}
      mode={<>
        {modes && <ModeSelect mode={modes} value={mode ?? modes.current} disabled={loading || create.isPending} onChange={setMode} />}
      </>}
      options={<ModelPicker key={projectId ?? noProject} scope={projectId ? { kind: 'project', projectId } : undefined} disabled={loading || create.isPending}
          value={choice} agents={groups} settings={selectedModel?.settings} onConfigureChange={setConfiguringModel}
          onValueChange={chooseModel} />} />
    <div aria-hidden="true" className="min-h-0 flex-1" />
  </>;
}
