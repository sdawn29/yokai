import { useEffect, useRef } from 'react';
import { Link, useNavigate } from '@tanstack/react-router';
import { Button, CheckIcon, ChevronDownIcon, ChevronRightIcon, FolderIcon, PlusIcon, TerminalIcon } from '@yokai/ui';
import type { AgentProvider, AgentSession } from '@yokai/workbench-contract';
import { useLayout } from '../../app/layout-state';
import { WorkspaceFrame } from '../../app/workspace-frame';
import { inputLimits, paths, sampleExtension, workspace } from '../../config/constants';
import { useWorkbench } from '../workbench';
import { workbenchClient } from '../../platform/client';
import { ContributionNav } from '../extension-views';
import { AgentConversation } from './components/agent-conversation';
import { SessionComposer } from './components/session-composer';
import { useCreateAgentSession } from './data/agent-mutations';
import { useAgentSnapshot } from './data/agent-queries';
import { HomeUtility } from './components/home-utility';
import { useSessionPreview } from './preview-state';
import { sampleSessionSchema, sampleSessions, sessionThreads } from './session-preview';
import type { HomeSessionId, SampleSessionId } from './session-preview';

function SessionNavigation({ sessionId, sessions, cursorAvailable }: {
  sessionId: HomeSessionId;
  sessions: AgentSession[];
  cursorAvailable: boolean;
}) {
  const navigate = useNavigate();
  const create = useCreateAgentSession();
  function start(provider: AgentProvider) {
    create.mutate({ provider }, {
      onSuccess: (id) => { if (id) void navigate({ to: paths.home, search: { session: id } }); },
    });
  }
  return <>
    <h2 className="section-heading">Sessions</h2>
    {workbenchClient.mode === 'desktop'
      ? <>
          <Button className="w-full justify-start" disabled={create.isPending}
            onClick={() => start('mock')}><PlusIcon size={15} />New session</Button>
          {cursorAvailable && <Button className="w-full justify-start" disabled={create.isPending}
            onClick={() => start('cursor')}><PlusIcon size={15} />New Cursor session</Button>}
        </>
      : <Link to={paths.home} search={{ session: 'new' }} aria-current={sessionId === 'new' ? 'page' : undefined} className="section-link">
          <PlusIcon size={15} />New session
        </Link>}
    {create.error && <p className="px-2 py-1 text-xs" role="alert">{create.error.message}</p>}
    <nav aria-label={workspace.name} className="session-thread mt-2">
      <h3 className="relative flex min-w-0 items-center gap-2 px-2 pt-1 pb-2 text-xs font-semibold text-muted">
        <FolderIcon size={15} className="shrink-0" aria-hidden="true" />{workspace.name}
      </h3>
      <ul role="list">
        {sessions.map(({ id, title }) => <li key={id}>
          <Link to={paths.home} search={{ session: id }} aria-current={id === sessionId ? 'page' : undefined}
            title={title} className="section-link block text-xs">
            <span className="line-clamp-2 break-words py-1">{title}</span>
          </Link>
        </li>)}
        {sessionThreads.map((id) => <li key={id}>
          <Link to={paths.home} search={{ session: id }} aria-current={id === sessionId ? 'page' : undefined}
            title={sampleSessions[id].title} className="section-link block text-xs">
            <span className="line-clamp-2 break-words py-1">{sampleSessions[id].title}</span>
          </Link>
        </li>)}
      </ul>
    </nav>
    <ContributionNav />
  </>;
}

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
                <span className="grid size-8 shrink-0 place-items-center rounded-lg border border-line bg-inset"><TerminalIcon size={14} aria-hidden="true" /></span>
                <span className="min-w-0"><strong className="block font-medium">Echo</strong><small className="block text-xs text-muted">Hello Yokai</small></span>
                <span className="ml-auto flex items-center gap-1.5 text-xs text-muted"><CheckIcon size={13} aria-hidden="true" />Completed</span>
                <ChevronDownIcon className="shrink-0 text-muted group-open:rotate-180" size={14} aria-hidden="true" />
              </summary>
              <pre className="border-t border-line bg-inset p-3 text-xs whitespace-pre-wrap">{JSON.stringify({ echo: session.heading })}</pre>
            </details>}
            {sessionId === 'release' && <SampleExtensionLink />}
          </article>
        </>}
        {sessionId === 'new' && !messages?.length && <div className="m-auto text-center">
          <h2 className="text-xl font-semibold">New session</h2>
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

export function HomePage({ sessionId }: { sessionId: HomeSessionId }) {
  const agents = useAgentSnapshot();
  const parsedSample = sampleSessionSchema.safeParse(sessionId);
  const sample = parsedSample.success ? parsedSample.data : undefined;
  const agent = agents.data?.sessions.find(({ id }) => id === sessionId);
  const title = sample ? sampleSessions[sample].title : agent?.title ?? 'Agent session';
  const sidebarOpen = useLayout((state) => state.homeRightOpen);
  const setSidebarOpen = useLayout((state) => state.setHomeRightOpen);
  const remember = useSessionPreview((state) => state.setLastSession);
  useEffect(() => remember(sessionId), [remember, sessionId]);

  const caption = sample ? 'Sample session' : agent?.provider === 'cursor' ? 'Cursor ACP' : 'Mock agent';
  return <WorkspaceFrame section="Home" title={title} caption={caption}
    sidebar={<SessionNavigation sessionId={sessionId} sessions={agents.data?.sessions ?? []}
      cursorAvailable={agents.data?.cursorAvailable ?? false} />}
    rightPane={{
      open: sidebarOpen,
      onOpen: () => setSidebarOpen(true),
      content: <HomeUtility onClose={() => {
        setSidebarOpen(false);
        requestAnimationFrame(() => document.getElementById('home-utility-open')?.focus());
      }} />,
    }}>
    {sample ? <Conversation sessionId={sample} />
      : agent ? <AgentConversation key={agent.id} session={agent} />
      : <div className="page-content">
          {agents.isPending ? <p role="status" className="text-sm text-muted">Loading session…</p>
            : <p className="text-sm text-muted">{agents.error?.message ?? 'This session is unavailable. Open a session from the sidebar.'}</p>}
        </div>}
  </WorkspaceFrame>;
}
