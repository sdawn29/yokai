import { useEffect, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import {
  ArrowUpIcon, Button, CheckIcon, ChevronRightIcon, CircleDashedIcon, CircleIcon, CornerDownLeftIcon,
  Disclosure, FileTextIcon, FolderIcon, ListChecksIcon, RetryIcon, StatusLabel,
  StopIcon, Textarea, Tooltip,
} from '../../src';
import { YokaiMark } from '../../../../apps/web/src/app/yokai-mark';
import codex from '../../../../apps/web/src/features/sessions/assets/codex.svg';
import './style.css';

const sample = 'Keep the keyboard shortcut and add a test for it.';
const isMac = navigator.platform.includes('Mac');
const model = <><img src={codex} className="invert" alt="" />GPT-5.4 · High</>;

function Message({ text, steer = false }: { text: string; steer?: boolean }) {
  return <div className="ms-auto grid max-w-[80%] justify-items-end gap-1">
    <p className="rounded-surface bg-raised px-4 py-2 whitespace-pre-wrap wrap-anywhere">{text}</p>
    {steer && <span className="flex items-center gap-1 pe-2 text-xs text-muted">
      <CheckIcon size={13} className="text-positive" />Steered
    </span>}
  </div>;
}

function Mock() {
  const [draft, setDraft] = useState(sample);
  const [running, setRunning] = useState(true);
  const [pending, setPending] = useState(false);
  const [messages, setMessages] = useState<{ id: number; text: string; steer: boolean }[]>([]);
  const field = useRef<HTMLTextAreaElement>(null);
  const log = useRef<HTMLDivElement>(null);
  const count = messages.reduce((total, message) => message.steer ? total + 1 : 0, 1);
  const limited = running && count >= 16;
  const ready = Boolean(draft.trim()) && !pending && !limited;

  useEffect(() => {
    if (!pending) return;
    const timer = window.setTimeout(() => {
      setMessages(previous => [...previous, { id: previous.length + 1, text: draft.trim(), steer: running }]);
      setDraft('');
      setPending(false);
      setRunning(true);
      field.current?.focus();
    }, 650);
    return () => window.clearTimeout(timer);
  }, [pending, draft, running]);

  useEffect(() => {
    if (log.current) log.current.scrollTop = log.current.scrollHeight;
  }, [messages, running]);

  return <main className="flex h-dvh flex-col bg-canvas text-ui leading-[22px] text-ink">
    <header className="flex min-h-11 items-center gap-2 border-b border-line px-3 sm:px-6">
      <YokaiMark />
      <span className="hidden items-center gap-2 text-muted sm:flex">yokai <ChevronRightIcon size={12} /></span>
      <h1 className="truncate font-semibold">Fix search focus</h1>
      <StatusLabel indicator={running ? 'running' : 'off'} tint>{running ? 'Running' : 'Stopped'}</StatusLabel>
      <Button className="ms-auto shrink-0 text-muted" onClick={() => window.location.reload()}><RetryIcon size={14} />Reset mock</Button>
    </header>
    <div ref={log} className="min-h-0 flex-1 overflow-y-auto px-4 sm:px-8">
      <article aria-label="Conversation" className="mx-auto flex min-h-full max-w-[720px] flex-col gap-6 py-6">
        <Message text="Fix the search dialog so closing it returns focus to the right place." />
        <section className="grid gap-3">
          <h2 className="flex items-center gap-2 text-xs text-muted"><strong className="font-semibold text-ink">Codex</strong>{model}</h2>
          <p>I’ll trace how Search opens and where focus goes when you dismiss it.</p>
          <Disclosure className="-mx-2 text-muted" summary={<><FileTextIcon size={16} />Read 3 files</>}>
            <ul className="grid gap-1 px-8 py-2 font-mono text-xs">
              <li>command-menu.tsx</li><li>search-dialog.tsx</li><li>session-composer.tsx</li>
            </ul>
          </Disclosure>
          <p>The dialog always sends focus to the composer. I’ll save the element that opened Search and restore focus there when the dialog closes.</p>
        </section>
        <Message steer text="If that element is gone, fall back to the composer." />
        <p>I’ll check that the original element is still mounted before restoring focus.</p>
        {messages.map(message => <div key={message.id} className="grid gap-4">
          <Message {...message} />
          <p>{message.text === sample ? 'I’ll keep ⌘K and Ctrl+K working and test focus after Escape.' :
            message.steer ? 'I’ll include that in the current change.' : 'I’ll start a new turn with that request.'}</p>
        </div>)}
        <div role="status" className="flex items-center gap-2 text-muted">
          <YokaiMark size={16} />{running ? 'Working…' : 'Response stopped'}
        </div>
      </article>
    </div>
    <footer className="px-4 pb-5 sm:px-8">
      <div className="mx-auto grid max-w-[720px] gap-2">
        {running && <Disclosure className="text-muted" summary={<>
          <ListChecksIcon size={16} /><span className="truncate">Restore focus when Search closes</span><span className="text-xs text-subtle">2/3</span>
        </>}>
          <ol className="grid max-h-[22vh] gap-1 overflow-auto px-2 py-2 text-xs">
            <li className="flex items-center gap-2"><CheckIcon size={14} />Trace the focus change</li>
            <li className="flex items-center gap-2 text-ink"><CircleDashedIcon size={14} />Restore focus with a fallback</li>
            <li className="flex items-center gap-2"><CircleIcon size={14} />Verify keyboard navigation</li>
          </ol>
        </Disclosure>}
        {limited && <p role="status" className="text-xs text-caution">16 instructions added. Send your draft after this response.</p>}
        <form className="ui-input-shell grid grid-cols-[minmax(0,1fr)_auto] items-end gap-x-2 border border-line bg-sidebar p-2 focus-within:border-edge sm:grid-cols-[minmax(0,1fr)_auto_auto]"
          onSubmit={event => { event.preventDefault(); if (ready) setPending(true); }}>
          <Textarea ref={field} surface="embedded" aria-label="Message" aria-describedby="composer-hint"
            aria-keyshortcuts={limited ? undefined : 'Meta+Enter Control+Enter'} rows={1} maxLength={8192}
            className="max-h-32 min-h-8 min-w-0 flex-1 px-2! py-1.5! text-ui leading-5! [field-sizing:content]"
            placeholder={running && !limited ? 'Guide the current response…' : 'Message Codex…'}
            value={draft} readOnly={pending} onChange={event => setDraft(event.currentTarget.value)}
            onKeyDown={event => {
              if (event.key === 'Enter' && (event.metaKey || event.ctrlKey) && !event.nativeEvent.isComposing) {
                event.preventDefault();
                if (ready && !event.repeat) event.currentTarget.form?.requestSubmit();
              }
            }} />
          <span id="composer-hint" role="status"
            className="col-span-2 row-start-2 px-2 text-xs text-muted sm:col-span-1 sm:col-start-2 sm:row-start-1 sm:py-2">
            {pending ? (running ? 'Steering…' : 'Sending…') : limited ? 'Next turn' :
              <><kbd className="font-sans font-medium text-ink">
                <span aria-hidden="true" className="inline-flex items-center gap-1 align-middle">
                  {isMac ? '⌘' : 'Ctrl'}<CornerDownLeftIcon size={13} />
                </span>
                <span className="sr-only">{isMac ? 'Command' : 'Control'} Enter</span>
              </kbd> {running ? 'to steer' : 'to send'}</>}
          </span>
          {running ?
            <Tooltip key="stop" text="Stop response"><Button type="button" variant="danger" className="size-main shrink-0 p-0!" aria-label="Stop response"
              onClick={() => { setPending(false); setRunning(false); field.current?.focus(); }}>
              <StopIcon size={15} />
            </Button></Tooltip>
            : <Tooltip key="send" text="Send message"><Button type="submit" variant="action" aria-label="Send message" disabled={!ready}>
            <ArrowUpIcon size={16} weight="bold" />
          </Button></Tooltip>}
        </form>
        <div className="flex flex-wrap items-center gap-2 px-1 text-xs text-subtle">
          <span className="ui-chip"><FolderIcon size={14} />yokai</span>
          <span className="ui-chip ms-auto">{model}</span>
        </div>
      </div>
    </footer>
  </main>;
}

createRoot(document.getElementById('root')!).render(<Mock />);
