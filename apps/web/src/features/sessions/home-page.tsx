import { useEffect, useRef } from 'react';
import { Link } from '@tanstack/react-router';
import { CheckIcon, ChevronDownIcon, ChevronRightIcon, TerminalIcon } from '@yokai/ui';
import { useLayout } from '../../app/layout-state';
import { WorkspaceFrame } from '../../app/workspace-frame';
import { inputLimits, paths, sampleExtension } from '../../config/constants';
import { useWorkbench } from '../workbench';
import { useProjects } from '../projects';
import { AgentConversation } from './components/agent-conversation';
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
      <div className="mx-auto flex min-h-64 w-full max-w-2xl flex-1 flex-col gap-5 px-5 py-6 md:px-8 xl:py-8">
        {session.prompt && <>
          <p className="conversation-message">{session.prompt}</p>
          <article className="text-sm leading-relaxed">
            <h2 className="mb-2 text-lg font-semibold tracking-tight">{session.heading}</h2>
            <p>{session.response}</p>
            {sessionId === 'release' && <details className="ui-surface group mt-4 overflow-hidden">
              <summary className="ui-control flex cursor-pointer list-none items-center gap-2.5 px-3 py-2.5 hover:bg-raised focus-visible:-outline-offset-2">
                <span className="grid size-8 shrink-0 place-items-center rounded-lg bg-inset"><TerminalIcon size={14} aria-hidden="true" /></span>
                <span className="min-w-0"><strong className="block font-medium">Echo</strong><small className="block text-xs text-muted">Hello Yokai</small></span>
                <span className="ml-auto flex items-center gap-1.5 text-xs text-muted"><CheckIcon size={13} aria-hidden="true" />Completed</span>
                <ChevronDownIcon className="shrink-0 text-muted group-open:rotate-180" size={14} aria-hidden="true" />
              </summary>
              <pre className="bg-inset p-3 text-xs whitespace-pre-wrap">{JSON.stringify({ echo: session.heading })}</pre>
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
      footer={<span className="text-xs text-muted">Messages stay in this preview.</span>} />
  </>;
}

function SampleExtensionLink() {
  const { data } = useWorkbench();
  const view = data?.views.find(({ id }) => id === sampleExtension.viewId);
  return view
    ? <Link to={paths.view} params={{ viewId: view.id }} className="action-link mt-4">
        Open Hello Yokai<ChevronRightIcon size={14} aria-hidden="true" />
      </Link>
    : <Link to={paths.extensions} className="action-link mt-4">
        Set up Hello Yokai<ChevronRightIcon size={14} aria-hidden="true" />
      </Link>;
}

export function HomePage({ sessionId, projectId }: { sessionId: HomeSessionId; projectId?: string }) {
  const agents = useAgentSnapshot();
  const projects = useProjects();
  const project = projects.data?.find(({ id }) => id === projectId);
  const parsedSample = sampleSessionSchema.safeParse(sessionId);
  const sample = !projectId && parsedSample.success ? parsedSample.data : undefined;
  const agent = agents.data?.sessions.find(({ id }) => id === sessionId);
  const sessionProject = projects.data?.find(({ id }) => id === agent?.projectId);
  const title = projectId ? project?.name ?? 'Project' : sample ? sampleSessions[sample].title : agent?.title ?? 'Agent session';
  const cursorAvailable = agents.data?.cursorAvailable ?? false;
  const sidebarOpen = useLayout((state) => state.homeRightOpen);
  const setSidebarOpen = useLayout((state) => state.setHomeRightOpen);
  const remember = useSessionPreview((state) => state.setLastHome);
  useEffect(() => remember(projectId ? { project: projectId } : { session: sessionId }), [remember, projectId, sessionId]);

  const caption = projectId ? undefined : sessionProject?.name ?? (sample ? 'Sample session' : agent?.provider === 'cursor' ? 'Cursor ACP' : 'Mock agent');
  return <WorkspaceFrame section="Home" title={title} caption={caption}
    sidebar={<SessionNavigation sessionId={projectId ? undefined : sessionId} sessions={agents.data?.sessions ?? []}
      projects={projects.data ?? []} projectId={projectId} projectsError={projects.error} cursorAvailable={cursorAvailable}
      loading={agents.isPending || projects.isPending} />}
    rightPane={{
      open: sidebarOpen,
      onOpen: () => setSidebarOpen(true),
      content: <HomeUtility onClose={() => {
        setSidebarOpen(false);
        requestAnimationFrame(() => document.getElementById('home-utility-open')?.focus());
      }} />,
    }}>
    {projectId ? project
      ? <ProjectOverview key={project.id} project={project} />
      : <div className="page-content">
          {projects.isPending ? <p role="status" className="text-sm text-muted">Loading project…</p>
            : <p role="status" className="text-sm text-muted">{projects.error?.message ?? 'This project is unavailable.'}</p>}
        </div>
      : sample ? <Conversation sessionId={sample} />
      : agent ? <AgentConversation key={agent.id} session={agent} />
      : <div className="page-content">
          {agents.isPending ? <p role="status" className="text-sm text-muted">Loading session…</p>
            : <p className="text-sm text-muted">{agents.error?.message ?? 'This session is unavailable. Open a session from the sidebar.'}</p>}
        </div>}
  </WorkspaceFrame>;
}
