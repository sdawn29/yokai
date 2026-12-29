import { useLayoutEffect, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import type { AgentProvider, AgentTurnView } from '@yokai/workbench-contract';
import { agentProviderNames } from '@yokai/workbench-contract';
import { BaseButton, Button, Card, ChevronRightIcon, CommandIcon, CornerDownLeftIcon, FileTypeIcon, PencilIcon, TriangleAlertIcon, Notice } from '@yokai/ui';
import { nativeTrafficLights, usePhone } from '../../../platform/client';
import { Spirit } from './live-status';
import { DetailsBlock } from './tool-row';
import { useAnswerCard } from './use-answer-card';

type Approval = NonNullable<AgentTurnView['approval']>;
type View = NonNullable<Approval['view']>;

/** Something the agent may not do without a yes. It takes the message box's place, and its focus when the box had it. */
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
  const phone = usePhone();
  const { card, ready, early } = useAnswerCard();
  const { view, details, description } = approval;
  const [full, setFull] = useState(false);
  const title = view?.command ? 'Run this command?'
    : view?.files ? view.files.length === 1 ? 'Edit this file?' : `Edit ${view.files.length} files?`
      : view ? description : 'Allow this request?';
  // Without a layout of its own a request is named by what the agent called it.
  const said = view ? [view.requester, view.reason, ...view.notes ?? []].filter(Boolean).join(' · ') : description;
  const waiting = disabled || !ready;
  function answer(approve: boolean, acceptEdits?: true) {
    if (waiting) return;
    // Kept here while the answer is on its way, since the button it was on turns off.
    card.current?.focus({ preventScroll: true });
    onAnswer(approve, acceptEdits);
  }

  return <Card ref={card} dock label="Approval required" tabIndex={-1} className="reveal-detail ui-focus-delegate min-h-0"
    icon={phone ? <Spirit mood="needs" size={40} /> : <TriangleAlertIcon size={16} className="text-caution" />}
    title={title} actions={stop}
    meta={<>
      <span className={phone ? '' : 'sr-only'}><span className="sr-only">Asked by </span>{agentProviderNames[provider]}</span>
      {/* A long path is cut at its start, which keeps the folder's own name. */}
      {view?.folder && <span dir="rtl" className="block truncate text-left" title={view.folder}><bdi dir="ltr">in {view.folder}</bdi></span>}
    </>}
    onKeyDown={(event) => {
      if (early(event)) return;
      const allow = event.key === 'Enter' && (event.metaKey || event.ctrlKey);
      if (!allow && event.key !== 'Escape') return;
      // Also stops a focused button from clicking itself on the same key.
      event.preventDefault();
      if (!event.repeat) answer(allow);
    }}
    footer={<>
      {(kept || view && details) && <span className="card-notes me-auto flex min-w-0 items-center gap-2 @max-md:basis-full">
        {view && details && <BaseButton type="button" aria-expanded={full} onClick={() => setFull(!full)}
          className="ui-press flex min-h-control items-center gap-1 rounded-control border-0 bg-transparent p-0 pe-2 text-xs text-muted hover:bg-selected hover:text-ink">
          <Cell><ChevronRightIcon size={12} className={`motion-safe:transition-transform ${full ? 'rotate-90' : ''}`} /></Cell><span>Full request</span>
        </BaseButton>}
        {kept && <DraftKept />}
      </span>}
      <Button variant="ghost" aria-keyshortcuts="Escape" className="enabled:hover:bg-selected!" disabled={disabled} aria-disabled={waiting} onClick={() => answer(false)}>
        Deny<KeyHint ready={ready}>Esc</KeyHint>
      </Button>
      {approval.allowsEdits && <Button variant="secondary" className="bg-selected! enabled:hover:bg-canvas!" title="Allow this, and switch the thread to Accept edits" disabled={disabled} aria-disabled={waiting}
        data-agent-confirm="Allow this and switch the thread to Accept edits" onClick={() => answer(true, true)}>Allow all edits</Button>}
      <Button variant="primary" aria-keyshortcuts="Meta+Enter Control+Enter" data-agent-confirm={description}
        disabled={disabled} aria-disabled={waiting} onClick={() => answer(true)}>
        {approval.kind === 'site' ? 'Allow in this thread' : 'Allow once'}<KeyHint ready={ready}><AllowKeys /></KeyHint>
      </Button>
    </>}>
    {said && <p className="max-h-20 shrink-0 overflow-auto py-1 ps-8 text-muted wrap-anywhere">{said}</p>}
    {/* The one part that gives up height in a short window, so the buttons never leave the card. */}
    <div className="-mx-2 flex min-h-10 flex-col overflow-auto empty:hidden">
      {view ? <Request view={view} /> : details && <Details text={details} />}
      {view && details && full && <Details text={details} />}
    </div>
    {view?.warnings && <ul aria-label="Warnings" className="grid shrink-0 gap-1 py-1 ps-2">
      {/* Its 12 px sign stands in the middle of the icon column. */}
      {view.warnings.map((warning) => <li key={warning}><Notice form="line" tone="caution" className="gap-3!">{warning}</Notice></li>)}
    </ul>}
  </Card>;
}

/** The first column of every line in the box, as wide as its buttons, so that all icons share its center. */
export const Cell = ({ children }: { children?: ReactNode }) => <span aria-hidden="true" className="grid w-control shrink-0 place-items-center">{children}</span>;

/** Says the message being written is safe behind the card. */
export function DraftKept() {
  return <span className="flex min-h-control min-w-0 items-center gap-1 text-xs text-subtle"><Cell><PencilIcon size={16} /></Cell>Draft kept</span>;
}

function Details({ text }: { text: string }) {
  return <div className="shrink-0 py-1 ps-10 pe-2"><DetailsBlock label="Operation details" text={text} /></div>;
}

/** A key that answers, faint until the card has focus and the key works. */
export function KeyHint({ ready, children }: { ready: boolean; children: ReactNode }) {
  return <span aria-hidden="true" className={`key-hint flex items-center text-xs font-normal transition-opacity @max-md:hidden ${ready ? 'opacity-40 group-focus-within/card:opacity-100' : 'opacity-20'}`}>{children}</span>;
}

export const AllowKeys = () => <>{nativeTrafficLights ? <CommandIcon size={12} /> : 'Ctrl'}<CornerDownLeftIcon size={12} /></>;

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

  return <div className="flex min-h-10 shrink-0 flex-col overflow-hidden">
    <div ref={box} role="group" tabIndex={0} aria-label={command ? 'Command' : files ? 'Changes' : 'Arguments'}
      className="max-h-48 min-h-0 overflow-auto font-mono text-xs leading-5">
      {command && <pre className="flex gap-1 px-2 py-1 font-mono">
        <Cell><span className="self-start text-subtle select-none">$</span></Cell><span className="min-w-0 whitespace-pre-wrap wrap-anywhere">{command}</span>
      </pre>}
      {files?.map((file) => <FileChange key={file.path} {...file} />)}
      {fields && <dl className="grid grid-cols-[minmax(0,max-content)_minmax(0,1fr)] gap-x-4 gap-y-1 py-1 ps-10 pe-2">
        {fields.map(({ name, value }, index) => <div key={index} className="contents">
          <dt className="max-w-32 font-sans text-subtle wrap-anywhere">{name}</dt>
          <dd className="whitespace-pre-wrap wrap-anywhere">{value}</dd>
        </div>)}
      </dl>}
    </div>
    {/* A request that does not fit says so: its last lines can be the ones that matter. */}
    {clipped && <p className="shrink-0 ps-10 pe-2 pt-1 text-xs text-subtle">Scroll to read all of it</p>}
  </div>;
}

const lineStyle: Record<string, string> = { '+': 'bg-positive/10', '-': 'bg-danger/10', '@': 'text-subtle' };
const signStyle: Record<string, string> = { '+': 'text-positive', '-': 'text-danger' };

function FileChange({ path, movedTo, diff }: NonNullable<View['files']>[number]) {
  const rows = diff ? diff.split('\n') : [];
  const count = (sign: string) => rows.filter((row) => row.startsWith(sign)).length;
  return <div>
    <div className="flex min-h-control min-w-0 items-center gap-1 ps-2 pe-4">
      <Cell><FileTypeIcon path={movedTo ?? path} /></Cell>
      <span className="min-w-0 wrap-anywhere">{path}{movedTo && <> → {movedTo}</>}</span>
      <span className="ms-auto flex shrink-0 gap-1 ps-1 tabular-nums">
        <span className="text-positive">+{count('+')}</span><span className="text-danger">−{count('-')}</span>
      </span>
    </div>
    <div className="py-1">
      {rows.map((row, index) => <div key={index} className={`flex gap-1 px-2 ${lineStyle[row[0]!] ?? ''}`}>
        {row.startsWith('@') ? <span className="ps-8 whitespace-pre-wrap wrap-anywhere">{row}</span> : <>
          <Cell><span className={`self-start select-none ${signStyle[row[0]!] ?? ''}`}>{row[0]}</span></Cell>
          <span className="min-w-0 whitespace-pre-wrap wrap-anywhere">{row.slice(1)}</span>
        </>}
      </div>)}
    </div>
  </div>;
}
