import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link } from '@tanstack/react-router';
import { isFilesTab, openPaneTabs } from '@yokai/workbench-contract';
import type { AgentProvider, WorkspaceFilesState, WorkspaceScope } from '@yokai/workbench-contract';
import { CheckIcon, ChevronRightIcon, EmptyState, TerminalIcon, Disclosure } from '@yokai/ui';
import { useLayout } from '../../app/layout-state';
import { WorkspaceFrame } from '../../app/workspace-frame';
import { inputLimits, paths, sampleExtension } from '../../config/constants';
import { workbenchClient } from '../../platform/client';
import { useWorkbench } from '../workbench';
import { useProjects } from '../projects';
import { AgentConversation } from './components/agent-conversation';
import { ThreadActions } from './components/thread-actions';
import { AgentReply, UserMessage } from './components/conversation-bubbles';
import { MarkdownReply } from './components/markdown-reply';
import { NewThread } from './components/new-thread';
import { SessionComposer } from './components/session-composer';
import { SessionNavigation } from './components/session-navigation';
import { ProjectOverview } from './components/project-overview';
import { useAgentSnapshot } from './data/agent-queries';
import { HomeUtility } from './components/home-utility';
import { SummaryButton, SummaryPanel } from './components/summary-panel';
import type { ActivityFileRequest } from './components/activity-file-preview';
import { useSessionPreview } from './preview-state';
import { sampleSessionSchema, sampleSessions } from './session-preview';
import type { HomeSessionId, SampleSessionId } from './session-preview';

function Conversation({ sessionId }: { sessionId: SampleSessionId }) {
  const session = sampleSessions[sessionId];
  const draft = useSessionPreview((state) => state.drafts[sessionId] ?? '');
  const messages = useSessionPreview((state) => state.messages[sessionId]);
  const write = useSessionPreview((state) => state.setDraft);
  const send = useSessionPreview((state) => state.addMessage);
  const log = useRef<HTMLDivElement>(null);
  const messageCount = messages?.length ?? 0;
  const canSend = Boolean(draft.trim());

  useEffect(() => {
    const element = log.current;
    if (element) element.scrollTop = messageCount > 0 ? element.scrollHeight : 0;
  }, [messageCount, sessionId]);

  function submit() {
    if (canSend) send(sessionId, draft.trim());
  }

  return <>
    <div ref={log} className="conversation-scroll flex flex-1 flex-col" role="log" aria-label="Sample conversation" tabIndex={0}>
      <div className="mx-auto flex min-h-40 w-full max-w-2xl shrink-0 grow flex-col gap-3 px-4 pt-3 pb-6 sm:px-5 md:px-8">
        {session.prompt && <>
          <UserMessage>{session.prompt}</UserMessage>
          <AgentReply>
            <article>
              <h2 className="ui-section-title mb-1">{session.heading}</h2>
              <MarkdownReply text={session.response} />
              {sessionId === 'release' && <Disclosure className="ui-surface mt-2 overflow-hidden bg-inset/45" triggerClassName="px-3 py-1.5"
                summary={<>
                  <span className="grid size-control shrink-0 place-items-center rounded-control bg-inset/45"><TerminalIcon size={14} /></span>
                  <span className="min-w-0"><strong className="block font-medium">Echo</strong><small className="block text-xs text-muted">Hello Yokai</small></span>
                  <span className="ml-auto flex items-center gap-1.5 text-xs text-muted"><CheckIcon size={13} />Completed</span>
                </>}>
                <pre className="bg-inset/45 p-2 text-xs whitespace-pre-wrap wrap-anywhere">{JSON.stringify({ echo: session.heading })}</pre>
              </Disclosure>}
              {sessionId === 'release' && <SampleExtensionLink />}
            </article>
          </AgentReply>
        </>}
        {sessionId === 'new' && !messages?.length && <div className="m-auto text-center">
          <h2 className="ui-page-title">New thread</h2>
          <p className="mt-1 text-ui text-muted">Try the sample composer.</p>
        </div>}
        {messages?.map((message, index) => <UserMessage key={index}>{message}</UserMessage>)}
      </div>
    </div>
    <SessionComposer draft={draft} onDraft={(value) => write(sessionId, value)} onSend={submit}
      limit={inputLimits.sampleMessage} placeholder={sessionId === 'new' ? 'Describe a task…' : 'Send a follow-up…'}
      context={<span className="px-1.5 text-xs text-muted">Messages stay in this preview.</span>} />
  </>;
}

function SampleExtensionLink() {
  const { data } = useWorkbench();
  const view = data?.views.find(({ id }) => id === sampleExtension.viewId);
  return view
    ? <Link to={paths.view} params={{ viewId: view.id }} className="action-link mt-2">
        Open Hello Yokai<ChevronRightIcon size={14} aria-hidden="true" />
      </Link>
    : <Link to={paths.extensions} className="action-link mt-2">
        Set up Hello Yokai<ChevronRightIcon size={14} aria-hidden="true" />
      </Link>;
}

export function HomePage({ sessionId, projectId, draftAgent }: { sessionId: HomeSessionId; projectId?: string; draftAgent?: AgentProvider }) {
  const agents = useAgentSnapshot();
  const projects = useProjects();
  const project = projects.data?.find(({ id }) => id === projectId);
  const desktop = workbenchClient.mode === 'desktop';
  const parsedSample = sampleSessionSchema.safeParse(sessionId);
  const draft = sessionId === 'new';
  const overview = Boolean(projectId) && !draft;
  const sample = !desktop && !overview && parsedSample.success ? parsedSample.data : undefined;
  const agent = agents.data?.sessions.find(({ id }) => id === sessionId);
  const sessionProject = projects.data?.find(({ id }) => id === agent?.projectId);
  const title = overview ? project?.name ?? 'Project' : draft ? 'New thread'
    : sample ? sampleSessions[sample].title : agent?.title ?? 'Agent session';
  const cursorAvailable = agents.data?.cursorAvailable ?? false;
  const codexAvailable = agents.data?.codexAvailable ?? false;
  const claudeAvailable = agents.data?.claudeAvailable ?? false;
  const defaultSidebarOpen = useLayout((state) => state.homeRightOpen);
  const defaultUtilityTab = useLayout((state) => state.utilityTab);
  const setDefaultSidebarOpen = useLayout((state) => state.setHomeRightOpen);
  const setDefaultUtilityTab = useLayout((state) => state.setUtilityTab);
  const summaryOpen = useLayout((state) => state.summaryOpen);
  const setSummaryOpen = useLayout((state) => state.setSummaryOpen);
  const unsavedTabs = useLayout((state) => state.utilityTabs);
  const setUnsavedTabs = useLayout((state) => state.setUtilityTabs);
  const [paneError, setPaneError] = useState<{ sessionId: string; message: string }>();
  const [activityFile, setActivityFile] = useState<{ request: ActivityFileRequest; revision: number }>();
  const activityRevision = useRef(0);
  const onActivityHandled = useCallback((revision: number) => {
    setActivityFile((current) => current?.revision === revision ? undefined : current);
  }, []);
  const workspaceProjectId = overview || draft ? projectId : undefined;
  const workspaceSessionId = !overview && !draft ? agent?.id : undefined;
  const savedPane = workspaceSessionId ? agent?.filesPane : undefined;
  const sidebarOpen = savedPane?.open ?? defaultSidebarOpen;
  const utilityTab = savedPane?.tab ?? defaultUtilityTab;
  const utilityTabs = workspaceSessionId ? openPaneTabs(savedPane) : unsavedTabs;
  const scope = useMemo<WorkspaceScope | undefined>(() => {
    if (workspaceProjectId) return { kind: 'project', projectId: workspaceProjectId };
    return workspaceSessionId ? { kind: 'thread', sessionId: workspaceSessionId } : undefined;
  }, [workspaceProjectId, workspaceSessionId]);
  const remember = useSessionPreview((state) => state.setLastHome);
  useEffect(() => remember(overview ? { project: projectId }
    : { session: sessionId, ...(draft ? { project: projectId, agent: draftAgent } : {}) }), [remember, overview, draft, projectId, sessionId, draftAgent]);

  const setLastThread = useLayout((state) => state.setLastThread);
  const openThread = overview ? undefined : agent?.id;
  useEffect(() => { if (openThread) setLastThread(openThread); }, [openThread, setLastThread]);

  async function updateUtility(patch: Pick<WorkspaceFilesState, 'open' | 'tab' | 'tabs' | 'width'>) {
    if (!workspaceSessionId) {
      if (patch.open !== undefined) setDefaultSidebarOpen(patch.open);
      if (patch.tab !== undefined) setDefaultUtilityTab(patch.tab);
      if (patch.tabs !== undefined) setUnsavedTabs(patch.tabs);
      return;
    }
    setPaneError(undefined);
    try {
      await workbenchClient.agents.setWorkspaceFilesState({ sessionId: workspaceSessionId, ...patch });
    } catch (error) {
      setPaneError({ sessionId: workspaceSessionId, message: error instanceof Error ? error.message : 'Could not save the Files pane.' });
    }
  }

  function openActivityFile(turnId: string, toolCallId: string, path: string, diffLine?: number) {
    if (!agent) return;
    setActivityFile({
      request: { sessionId: agent.id, turnId, toolCallId, path, ...(diffLine === undefined ? {} : { diffLine }) },
      revision: ++activityRevision.current,
    });
    // The file opens in the Files tab being read, else the first one.
    const target = isFilesTab(utilityTab) && utilityTabs.includes(utilityTab) ? utilityTab : utilityTabs.find(isFilesTab) ?? 'files';
    void updateUtility({ open: true, tab: target, tabs: utilityTabs.includes(target) ? utilityTabs : [...utilityTabs, target] });
  }

  /** Opens Changes on what is not committed. */
  async function reviewUncommitted() {
    if (!workspaceSessionId) return;
    setPaneError(undefined);
    try {
      await workbenchClient.agents.setWorkspaceFilesState({ sessionId: workspaceSessionId, open: true, tab: 'changes',
        tabs: utilityTabs.includes('changes') ? utilityTabs : [...utilityTabs, 'changes'], changes: { source: 'uncommitted' } });
    } catch (error) {
      setPaneError({ sessionId: workspaceSessionId, message: error instanceof Error ? error.message : 'Could not open Changes.' });
    }
  }
  function closeSummary() {
    setSummaryOpen(false);
    requestAnimationFrame(() => document.getElementById('thread-summary-toggle')?.focus());
  }
  const summary = workspaceSessionId && agent && scope ? agent : undefined;

  const parent = overview ? project && 'Projects' : draft ? project?.name
    : sessionProject?.name ?? (sample ? 'Sample session' : undefined);
  return <WorkspaceFrame section="Home" title={title} parent={parent} heading={!(overview && project)}
    actions={workspaceSessionId && agent && <>
      <SummaryButton open={summaryOpen} waiting={agent.turns.at(-1)?.approval?.status === 'pending'} onToggle={() => setSummaryOpen(!summaryOpen)} />
      <ThreadActions key={agent.id} session={agent} />
    </>}
    ownScroll={!overview && Boolean(draft || sample || agent)}
    sidebar={<SessionNavigation sessionId={overview ? undefined : sessionId} sessions={agents.data?.sessions ?? []}
      projects={projects.data ?? []} projectId={projectId} projectsError={projects.error} />}
    rightPane={{
      open: sidebarOpen,
      onOpen: () => updateUtility({ open: true }),
      size: workspaceSessionId ? { sessionId: workspaceSessionId, width: savedPane?.width, onCommit: (width) => updateUtility({ width }) } : undefined,
      content: (view) => sidebarOpen && <HomeUtility view={view} key={workspaceProjectId ?? (workspaceSessionId && `${workspaceSessionId}:${agent?.projectId ?? agent?.provider}`)}
        scope={scope} savedFilesPane={savedPane} turn={workspaceSessionId ? agent?.turns.at(-1) : undefined} onOpenActivity={openActivityFile} tabs={utilityTabs} tab={utilityTab} onPaneChange={(patch) => void updateUtility(patch)}
        onActivityHandled={onActivityHandled} activityFile={agent && activityFile?.request.sessionId === agent.id ? activityFile : undefined}
        onClose={async () => {
          await updateUtility({ open: false });
          requestAnimationFrame(() => document.getElementById('home-utility-open')?.focus());
        }} />,
    }}>
    {summary && summaryOpen && scope && <SummaryPanel key={`summary:${summary.id}`} session={summary} projectName={sessionProject?.name} scope={scope}
      onClose={closeSummary} onOpenActivity={openActivityFile} onReview={() => void reviewUncommitted()} />}
    {paneError && paneError.sessionId === workspaceSessionId &&
      <p role="alert" className="rule-b shrink-0 px-4 py-2 text-ui">{paneError.message}</p>}
    {agents.data?.historyError && <p role="alert" className="rule-b shrink-0 px-4 py-2 text-ui">{agents.data.historyError}</p>}
    {draft && desktop ? <NewThread projects={projects.data ?? []} projectId={projectId}
      draftAgent={draftAgent} cursorAvailable={cursorAvailable} codexAvailable={codexAvailable} claudeAvailable={claudeAvailable} nativeModels={agents.data?.nativeModels}
      loading={agents.isPending || projects.isPending} />
      : overview ? project
      ? <ProjectOverview key={project.id} project={project} threads={agents.data?.sessions.filter((session) => session.projectId === project.id) ?? []} />
      : <div className="page-content">
          {projects.isPending ? <p role="status" className="text-ui text-muted">Loading project…</p>
            : <EmptyState title="Project unavailable" description={projects.error?.message} />}
        </div>
      : sample ? <Conversation sessionId={sample} />
      : agent ? <AgentConversation key={agent.id} session={agent} cursorAvailable={cursorAvailable}
        codexAvailable={codexAvailable} claudeAvailable={claudeAvailable} nativeModels={agents.data?.nativeModels}
        openFile={openActivityFile} />
      : <div className="page-content">
          {agents.isPending ? <p role="status" className="text-ui text-muted">Loading session…</p>
            : <EmptyState title="Thread unavailable" description={agents.error?.message ?? 'Open a thread from the sidebar.'} />}
        </div>}
  </WorkspaceFrame>;
}
