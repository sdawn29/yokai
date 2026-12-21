import { useLayoutEffect, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import type { AgentProvider, AgentTurnView } from '@yokai/workbench-contract';
import { agentProviderNames } from '@yokai/workbench-contract';
import { Button, ChevronRightIcon, Collapsible, CollapsiblePanel, CollapsibleTrigger, CommandIcon, CornerDownLeftIcon,
  FileTypeIcon, TriangleAlertIcon } from '@yokai/ui';
import { nativeTrafficLights } from '../../../platform/client';
import { AgentLogo } from './agent-logo';
import { MarkdownReply } from './markdown/markdown-reply';
import { DetailsBlock } from './tool-row';

type Approval = NonNullable<AgentTurnView['approval']>;
type View = NonNullable<Approval['view']>;

export function PendingApproval({ approval, provider, disabled, onAnswer }: {
  approval: Approval;
  provider: AgentProvider;
  disabled: boolean;
  onAnswer(approve: boolean, acceptEdits?: true): void;
}) {
  const plan = approval.kind === 'plan';
  const { view, details, description } = approval;
  const title = plan ? 'Start on this plan?'
    : view?.command ? 'Run this command?'
      : view?.files ? view.files.length === 1 ? 'Edit this file?' : `Edit ${view.files.length} files?`
        : view ? description : 'Allow this request?';
  // Without a layout of its own a request is named by what the agent called it.
  const said = view ? [view.requester, view.reason, ...view.notes ?? []].filter(Boolean).join(' · ') : plan ? '' : description;

  return <section aria-label="Approval required" className="reveal-detail group flex min-h-0 min-w-0 flex-col gap-2.5 rounded-surface border border-solid border-line bg-sidebar p-3"
    onKeyDown={(event) => {
      const allow = event.key === 'Enter' && (event.metaKey || event.ctrlKey);
      if (!allow && event.key !== 'Escape') return;
      // Also stops a focused button from clicking itself on the same key.
      event.preventDefault();
      if (!disabled && !event.repeat) onAnswer(allow);
    }}>
    <div className="flex min-w-0 items-start gap-2">
      <TriangleAlertIcon aria-hidden="true" size={13} className="mt-0.75 shrink-0 text-caution" />
      <h3 className="min-w-0 text-ui font-semibold wrap-anywhere">{title}</h3>
      <p className="ms-auto flex max-w-1/2 shrink-0 items-center gap-1.5 text-xs leading-5 text-subtle">
        {provider !== 'mock' && <AgentLogo provider={provider} size={13} />}
        <span className="sr-only">Asked by {agentProviderNames[provider]}</span>
        {/* A long path is cut at its start, which keeps the folder's own name. */}
        {view?.folder && <span dir="rtl" className="truncate" title={view.folder}><span className="sr-only">in </span><bdi dir="ltr">{view.folder}</bdi></span>}
      </p>
    </div>
    {said && <p className="max-h-20 shrink-0 overflow-auto text-xs leading-5 text-muted wrap-anywhere">{said}</p>}
    <Collapsible className="flex min-h-0 flex-col gap-2.5">
      {/* The one part that gives up height in a short window, so the buttons never leave the card. */}
      <div className="flex min-h-10 flex-col gap-2.5 overflow-auto">
        {plan ? details && <div role="group" tabIndex={0} aria-label="Plan" className="max-h-48 shrink-0 overflow-auto rounded-field bg-inset px-3 py-2">
          <MarkdownReply text={details} />
        </div>
          : view ? <Request view={view} />
            : details && <DetailsBlock label="Operation details" text={details} />}
        {view && details && <CollapsiblePanel className="shrink-0"><DetailsBlock label="Operation details" text={details} /></CollapsiblePanel>}
      </div>
      {view?.warnings && <ul aria-label="Warnings" className="flex shrink-0 flex-wrap gap-1.5">
        {view.warnings.map((warning) => <li key={warning} className="rounded-md bg-caution-soft px-2 text-xs leading-5 text-caution wrap-anywhere">{warning}</li>)}
      </ul>}
      <div className="flex shrink-0 flex-wrap items-center justify-end gap-2">
        {view && details && <CollapsibleTrigger className="group/full me-auto flex min-h-control items-center gap-1 rounded-control px-1.5
          text-xs text-muted hover:bg-raised after:hidden">
          <ChevronRightIcon size={11} className="group-aria-expanded/full:rotate-90 motion-safe:transition-transform" />Full request
        </CollapsibleTrigger>}
        <Button variant="ghost" aria-keyshortcuts="Escape" disabled={disabled} onClick={() => onAnswer(false)}>
          {plan ? 'Keep planning' : 'Deny'}<Keys>esc</Keys>
        </Button>
        {approval.allowsEdits && <Button variant="secondary" title="Allow this, and switch the thread to Accept edits" disabled={disabled}
          data-agent-confirm="Allow this and switch the thread to Accept edits" onClick={() => onAnswer(true, true)}>Allow all edits</Button>}
        <Button variant="primary" aria-keyshortcuts="Meta+Enter Control+Enter" data-agent-confirm={description}
          disabled={disabled} onClick={() => onAnswer(true)}>
          {plan ? 'Approve plan' : 'Allow once'}
          <span aria-hidden="true" className="flex items-center opacity-40 group-focus-within:opacity-70">
            {nativeTrafficLights ? <CommandIcon size={11} /> : 'Ctrl'}<CornerDownLeftIcon size={11} />
          </span>
        </Button>
      </div>
    </Collapsible>
  </section>;
}

/** A key that answers, faint until the card has focus and the key works. */
function Keys({ children }: { children: ReactNode }) {
  return <kbd aria-hidden="true" className="ui-keycap opacity-50 group-focus-within:opacity-100">{children}</kbd>;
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

  return <div className="flex min-h-10 shrink-0 flex-col overflow-hidden rounded-field bg-inset">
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
    <div className="rule-b flex min-w-0 items-center gap-2 px-3 py-1.5">
      <FileTypeIcon path={movedTo ?? path} />
      <span className="min-w-0 wrap-anywhere">{path}{movedTo && <> → {movedTo}</>}</span>
      <span className="ms-auto shrink-0 tabular-nums">
        <span className="text-positive">+{count('+')}</span> <span className="text-danger">−{count('-')}</span>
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
