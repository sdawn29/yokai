import { useEffect, useRef } from 'react';
import { Link } from '@tanstack/react-router';
import { ArrowUpIcon, Button, CheckIcon, ChevronDownIcon, ChevronRightIcon, FolderIcon, PlusIcon, TerminalIcon, Textarea } from '@yokai/ui';
import { useLayout } from '../../app/layout-state';
import { WorkspaceFrame } from '../../app/workspace-frame';
import { inputLimits, paths, sampleExtension, workspace } from '../../config/constants';
import { useWorkbench } from '../workbench';
import { ContributionNav } from '../extension-views';
import { HomeUtility } from './components/home-utility';
import { useSessionPreview } from './preview-state';
import { sampleSessions, sessionThreads } from './session-preview';
import type { SampleSessionId } from './session-preview';

function SessionNavigation({ sessionId }: { sessionId: SampleSessionId }) {
  return <>
    <h2 className="section-heading">Sessions</h2>
    <Link to={paths.home} search={{ session: 'new' }} aria-current={sessionId === 'new' ? 'page' : undefined} className="section-link">
      <PlusIcon size={15} aria-hidden="true" />New session
    </Link>
    <nav aria-label={workspace.name} className="session-thread mt-2">
      <h3 className="relative flex min-w-0 items-center gap-2 px-2 pt-1 pb-2 text-xs font-semibold text-muted">
        <FolderIcon size={15} className="shrink-0" aria-hidden="true" />{workspace.name}
      </h3>
      <ul role="list">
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
    <div className="mx-auto w-full max-w-2xl shrink-0 px-5 pt-2 pb-5 md:px-8">
      <section aria-label="Message composer" className="ui-surface ui-input-shell rounded-2xl border-edge p-2">
        <Textarea surface="embedded" aria-label="Message" placeholder={sessionId === 'new' ? 'Describe a task…' : 'Send a follow-up…'}
          rows={2} maxLength={inputLimits.sampleMessage} value={draft} onValueChange={(value) => write(sessionId, value)}
          aria-describedby="sample-composer-note"
          onKeyDown={(event) => {
            if (!event.nativeEvent.isComposing && event.key === 'Enter' && (event.metaKey || event.ctrlKey)) {
              event.preventDefault();
              submit();
            }
          }} className="max-h-32 min-h-12 px-2 [field-sizing:content]" />
        <div className="flex items-center justify-between gap-2 px-1 pt-1">
          <span id="sample-composer-note" className="text-xs text-muted">Messages stay in this preview.</span>
          <Button aria-label="Send message" variant="primary" disabled={!canSend} onClick={submit} className="px-1">
            <ArrowUpIcon size={16} aria-hidden="true" />
          </Button>
        </div>
      </section>
    </div>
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

export function HomePage({ sessionId }: { sessionId: SampleSessionId }) {
  const sidebarOpen = useLayout((state) => state.homeRightOpen);
  const setSidebarOpen = useLayout((state) => state.setHomeRightOpen);
  const remember = useSessionPreview((state) => state.setLastSession);
  useEffect(() => remember(sessionId), [remember, sessionId]);

  return <WorkspaceFrame section="Home" title={sampleSessions[sessionId].title} caption="Sample session"
    sidebar={<SessionNavigation sessionId={sessionId} />}
    rightPane={{
      open: sidebarOpen,
      onOpen: () => setSidebarOpen(true),
      content: <HomeUtility onClose={() => {
        setSidebarOpen(false);
        requestAnimationFrame(() => document.getElementById('home-utility-open')?.focus());
      }} />,
    }}>
    <Conversation sessionId={sessionId} />
  </WorkspaceFrame>;
}
