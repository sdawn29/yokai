import { useLayoutEffect, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import type { AgentProvider, AgentTurnView } from '@yokai/workbench-contract';
import { agentProviderNames } from '@yokai/workbench-contract';
import { Button, Card, ChevronRightIcon, CommandIcon, CornerDownLeftIcon, FileTypeIcon, PencilIcon, TriangleAlertIcon, Keycaps, Notice } from '@yokai/ui';
import { nativeTrafficLights, usePhone } from '../../../platform/client';
import { MarkdownReply } from './markdown/markdown-reply';
import { Spirit } from './live-status';
import { DetailsBlock } from './tool-row';

type Approval = NonNullable<AgentTurnView['approval']>;
type View = NonNullable<Approval['view']>;

export function PendingApproval({ approval, provider, disabled, stop, kept, onAnswer }: {
  approval: Approval;
  provider: AgentProvider;
  disabled: boolean;
  /** Stops the whole turn: the message box, which has that button, is out of the way. */
  stop?: ReactNode;
  /** A message was being written and comes back after the answer. */
  kept?: boolean;
  onAnswer(approve: boolean, acceptEdits?: true): void;
}) {
  const plan = approval.kind === 'plan';
  const phone = usePhone();
  const { view, details, description } = approval;
  const [full, setFull] = useState(false);
  const title = plan ? 'Start on this plan?'
    : view?.command ? 'Run this command?'
      : view?.files ? view.files.length === 1 ? 'Edit this file?' : `Edit ${view.files.length} files?`
        : view ? description : 'Allow this request?';
  // Without a layout of its own a request is named by what the agent called it.
  const said = view ? [view.requester, view.reason, ...view.notes ?? []].filter(Boolean).join(' · ') : plan ? '' : description;

  return <Card dock label="Approval required" tabIndex={-1} className="reveal-detail ui-focus-delegate min-h-0" icon={phone ? <Spirit mood="needs" size={40} /> : <TriangleAlertIcon size={16} className="shrink-0 text-caution" />}
    title={title} actions={stop}
    meta={<>
      <span className={phone ? '' : 'sr-only'}><span className="sr-only">Asked by </span>{agentProviderNames[provider]}</span>
      {/* A long path is cut at its start, which keeps the folder's own name. */}
      {view?.folder && <span dir="rtl" className="block truncate text-left" title={view.folder}><span className="sr-only">in </span><bdi dir="ltr">{view.folder}</bdi></span>}
    </>}
    onKeyDown={(event) => {
      const allow = event.key === 'Enter' && (event.metaKey || event.ctrlKey);
      if (!allow && event.key !== 'Escape') return;
      // Also stops a focused button from clicking itself on the same key.
      event.preventDefault();
      if (!disabled && !event.repeat) onAnswer(allow);
    }}
    footer={<>
      {kept && <DraftKept />}
      {view && details && <Button variant="ghost" aria-expanded={full} className="me-auto gap-1 ps-1! text-xs @max-lg:basis-full @max-lg:justify-start font-normal text-muted" onClick={() => setFull(!full)}>
        <ChevronRightIcon size={12} className={`motion-safe:transition-transform ${full ? 'rotate-90' : ''}`} />Full request
      </Button>}
      <Button variant="ghost" aria-keyshortcuts="Escape" disabled={disabled} onClick={() => onAnswer(false)}>
        {plan ? 'Keep planning' : 'Deny'}<Keys>Esc</Keys>
      </Button>
      {approval.allowsEdits && <Button variant="secondary" title="Allow this, and switch the thread to Accept edits" disabled={disabled}
        data-agent-confirm="Allow this and switch the thread to Accept edits" onClick={() => onAnswer(true, true)}>Allow all edits</Button>}
      <Button variant="primary" aria-keyshortcuts="Meta+Enter Control+Enter" data-agent-confirm={description}
        disabled={disabled} onClick={() => onAnswer(true)}>
        {plan ? 'Approve plan' : approval.kind === 'site' ? 'Allow in this thread' : 'Allow once'}
        <span aria-hidden="true" className="key-hint flex items-center opacity-40 group-focus-within/card:opacity-70">
          {nativeTrafficLights ? <CommandIcon size={12} /> : 'Ctrl'}<CornerDownLeftIcon size={12} />
        </span>
      </Button>
    </>}>
    {said && <p className="max-h-20 shrink-0 overflow-auto px-3 pb-2 leading-5 text-muted wrap-anywhere">{said}</p>}
    {/* The one part that gives up height in a short window, so the buttons never leave the card. */}
    <div className="flex min-h-10 flex-col overflow-auto empty:hidden">
      {plan ? details && <div role="group" tabIndex={0} aria-label="Plan" className="rule-t max-h-48 shrink-0 overflow-auto px-3 py-2">
        <MarkdownReply text={details} />
      </div>
        : view ? <Request view={view} />
          : details && <Details text={details} />}
      {view && details && full && <Details text={details} />}
    </div>
    {view?.warnings && <ul aria-label="Warnings" className="grid shrink-0 gap-1 px-3 pb-2">
      {view.warnings.map((warning) => <li key={warning}><Notice form="line" tone="caution">{warning}</Notice></li>)}
    </ul>}
  </Card>;
}

/** Says the message being written is safe behind the card. */
export function DraftKept() {
  return <span className="me-auto flex min-w-0 items-center gap-2 px-1 text-xs text-subtle"><PencilIcon size={16} className="shrink-0" />Draft kept</span>;
}

function Details({ text }: { text: string }) {
  return <div className="rule-t shrink-0 px-3 py-2"><DetailsBlock label="Operation details" text={text} /></div>;
}

/** A key that answers, faint until the card has focus and the key works. */
function Keys({ children }: { children: string }) {
  return <span aria-hidden="true" className="opacity-50 group-focus-within/card:opacity-100"><Keycaps keys={children} /></span>;
}

/** The thing being approved, as itself: a command, changes to files, or the arguments of a call. */
function Request({ view: { command, files, fields } }: { view: View }) {
  const box = useRef<HTMLDivElement>(null);
  const [clipped, setClipped] = useState(false);
  useLayoutEffect(() => {
    const element = box.current!;
    const observer = new ResizeObserver(() => setClipped(element.scrollHeight > element.clientHeight + 1));
    observer.observe(element);
    return () => observer.disconnect();
  }, []);

  return <div className="rule-t flex min-h-10 shrink-0 flex-col overflow-hidden">
    <div ref={box} role="group" tabIndex={0} aria-label={command ? 'Command' : files ? 'Changes' : 'Arguments'}
      className="ui-dividers max-h-48 min-h-0 overflow-auto font-mono text-xs leading-5">
      {command && <pre className="px-3 py-2 font-mono whitespace-pre-wrap wrap-anywhere">
        <span aria-hidden="true" className="text-subtle select-none">$ </span>{command}
      </pre>}
      {files?.map((file) => <FileChange key={file.path} {...file} />)}
      {fields && <dl className="grid grid-cols-[minmax(0,max-content)_minmax(0,1fr)] gap-x-4 gap-y-1 px-3 py-2">
        {fields.map(({ name, value }, index) => <div key={index} className="contents">
          <dt className="max-w-32 font-sans text-subtle wrap-anywhere">{name}</dt>
          <dd className="whitespace-pre-wrap wrap-anywhere">{value}</dd>
        </div>)}
      </dl>}
    </div>
    {/* A request that does not fit says so: its last lines can be the ones that matter. */}
    {clipped && <p className="rule-t shrink-0 px-3 py-1 text-caption text-muted">Scroll to read all of it</p>}
  </div>;
}

const lineStyle: Record<string, string> = { '+': 'bg-positive/10', '-': 'bg-danger/10', '@': 'text-subtle' };
const signStyle: Record<string, string> = { '+': 'text-positive', '-': 'text-danger' };

function FileChange({ path, movedTo, diff }: NonNullable<View['files']>[number]) {
  const rows = diff ? diff.split('\n') : [];
  const count = (sign: string) => rows.filter((row) => row.startsWith(sign)).length;
  return <div>
    <div className="rule-b flex min-w-0 items-center gap-2 px-3 py-2">
      <FileTypeIcon path={movedTo ?? path} />
      <span className="min-w-0 wrap-anywhere">{path}{movedTo && <> → {movedTo}</>}</span>
      <span className="ms-auto flex shrink-0 gap-1 tabular-nums">
        <span className="text-positive">+{count('+')}</span><span className="text-danger">−{count('-')}</span>
      </span>
    </div>
    <div className="py-1">
      {rows.map((row, index) => <div key={index} className={`flex px-3 ${lineStyle[row[0]!] ?? ''}`}>
        {row.startsWith('@') ? <span className="whitespace-pre-wrap wrap-anywhere">{row}</span> : <>
          <span className={`w-4 shrink-0 select-none ${signStyle[row[0]!] ?? ''}`}>{row[0]}</span>
          <span className="min-w-0 whitespace-pre-wrap wrap-anywhere">{row.slice(1)}</span>
        </>}
      </div>)}
    </div>
  </div>;
}
