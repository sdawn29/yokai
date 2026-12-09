import { useEffect, useRef } from 'react';
import { Link } from '@tanstack/react-router';
import type { AgentProvider } from '@yokai/workbench-contract';
import { CheckIcon, ChevronDownIcon, ChevronRightIcon, EmptyState, TerminalIcon } from '@yokai/ui';
import { useLayout } from '../../app/layout-state';
import { WorkspaceFrame } from '../../app/workspace-frame';
import { inputLimits, paths, sampleExtension } from '../../config/constants';
import { workbenchClient } from '../../platform/client';
import { useWorkbench } from '../workbench';
import { useProjects } from '../projects';
import { AgentConversation } from './components/agent-conversation';
import { NewThread } from './components/new-thread';
import { SessionComposer } from './components/session-composer';
import { SessionNavigation } from './components/session-navigation';
import { ProjectOverview } from './components/project-overview';
import { useAgentSnapshot } from './data/agent-queries';
import { HomeUtility } from './components/home-utility';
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
    <div ref={log} className="conversation-scroll flex flex-1 flex-col focus-visible:-outline-offset-2" role="log" aria-label="Sample conversation" tabIndex={0}>
      <div className="mx-auto flex min-h-40 w-full max-w-2xl flex-1 flex-col gap-3 px-4 py-3 sm:px-5 md:px-8">
        {session.prompt && <>
          <p className="conversation-message">{session.prompt}</p>
          <article className="text-sm leading-relaxed">
            <h2 className="ui-section-title mb-1">{session.heading}</h2>
            <p>{session.response}</p>
            {sessionId === 'release' && <details className="ui-surface group mt-2 overflow-hidden">
              <summary className="ui-row ui-control cursor-pointer list-none hover:bg-raised focus-visible:-outline-offset-2">
                <span className="grid size-control shrink-0 place-items-center rounded-control bg-inset"><TerminalIcon size={14} aria-hidden="true" /></span>
                <span className="min-w-0"><strong className="block font-medium">Echo</strong><small className="block text-xs text-muted">Hello Yokai</small></span>
                <span className="ml-auto flex items-center gap-1.5 text-xs text-muted"><CheckIcon size={13} aria-hidden="true" />Completed</span>
                <ChevronDownIcon className="shrink-0 text-muted group-open:rotate-180" size={14} aria-hidden="true" />
              </summary>
              <pre className="bg-inset p-2 text-xs whitespace-pre-wrap">{JSON.stringify({ echo: session.heading })}</pre>
            </details>}
            {sessionId === 'release' && <SampleExtensionLink />}
          </article>
        </>}
        {sessionId === 'new' && !messages?.length && <div className="m-auto text-center">
          <h2 className="text-xl font-semibold">New thread</h2>
          <p className="mt-1 text-sm text-muted">Try the sample composer.</p>
        </div>}
        {messages?.map((message, index) => <p className="conversation-message" key={index}>
          {message}
        </p>)}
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
  const parsedSample = sampleSessionSchema.safeParse(sessionId);
  const draft = sessionId === 'new';
  const overview = Boolean(projectId) && !draft;
  const sample = !overview && parsedSample.success ? parsedSample.data : undefined;
  const agent = agents.data?.sessions.find(({ id }) => id === sessionId);
  const sessionProject = projects.data?.find(({ id }) => id === agent?.projectId);
  const title = overview ? project?.name ?? 'Project' : sample ? sampleSessions[sample].title : agent?.title ?? 'Agent session';
  const cursorAvailable = agents.data?.cursorAvailable ?? false;
  const codexAvailable = agents.data?.codexAvailable ?? false;
  const claudeAvailable = agents.data?.claudeAvailable ?? false;
  const sidebarOpen = useLayout((state) => state.homeRightOpen);
  const setSidebarOpen = useLayout((state) => state.setHomeRightOpen);
  const remember = useSessionPreview((state) => state.setLastHome);
  useEffect(() => remember(overview ? { project: projectId }
    : { session: sessionId, ...(draft ? { project: projectId, agent: draftAgent } : {}) }), [remember, overview, draft, projectId, sessionId, draftAgent]);

  const caption = overview || draft ? undefined : sessionProject?.name ?? (sample ? 'Sample session' : 'Standalone thread');
  return <WorkspaceFrame section="Home" title={title} caption={caption}
    ownScroll={!overview && Boolean(draft || sample || agent)}
    sidebar={<SessionNavigation sessionId={overview ? undefined : sessionId} sessions={agents.data?.sessions ?? []}
      projects={projects.data ?? []} projectId={projectId} projectsError={projects.error} />}
    rightPane={{
      open: sidebarOpen,
      onOpen: () => setSidebarOpen(true),
      content: <HomeUtility onClose={() => {
        setSidebarOpen(false);
        requestAnimationFrame(() => document.getElementById('home-utility-open')?.focus());
      }} />,
    }}>
    {agents.data?.historyError && <p role="alert" className="rule-b shrink-0 px-4 py-2 text-sm">{agents.data.historyError}</p>}
    {draft && workbenchClient.mode === 'desktop' ? <NewThread projects={projects.data ?? []} projectId={projectId}
      draftAgent={draftAgent} cursorAvailable={cursorAvailable} codexAvailable={codexAvailable} claudeAvailable={claudeAvailable} nativeModels={agents.data?.nativeModels}
      loading={agents.isPending || projects.isPending} />
      : overview ? project
      ? <ProjectOverview key={project.id} project={project} threads={agents.data?.sessions.filter((session) => session.projectId === project.id) ?? []} />
      : <div className="page-content">
          {projects.isPending ? <p role="status" className="text-sm text-muted">Loading project…</p>
            : <EmptyState title="Project unavailable" description={projects.error?.message} />}
        </div>
      : sample ? <Conversation sessionId={sample} />
      : agent ? <AgentConversation key={agent.id} session={agent} cursorAvailable={cursorAvailable} codexAvailable={codexAvailable} claudeAvailable={claudeAvailable} nativeModels={agents.data?.nativeModels} />
      : <div className="page-content">
          {agents.isPending ? <p role="status" className="text-sm text-muted">Loading session…</p>
            : <EmptyState title="Thread unavailable" description={agents.error?.message ?? 'Open a thread from the sidebar.'} />}
        </div>}
  </WorkspaceFrame>;
}
