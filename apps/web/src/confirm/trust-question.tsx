import { useState } from 'react';
import type { ComponentType } from 'react';
import {
  BlocksIcon, BranchIcon, FolderIcon, HandIcon, LightningIcon, LockIcon, Notice, PageGroup, PencilIcon, PlugIcon, ShieldKeyholeIcon, SlidersIcon,
  StatusLabel, SubagentsIcon, TerminalIcon, UserIcon, Collapsible, CollapsiblePanel, CollapsibleTrigger, ConfirmDescription, Chevron,
} from '@yokai/ui';
import type { Confirmation, ConfirmationIcon, ConfirmationRow } from '@yokai/workbench-contract';

const icons: Record<ConfirmationIcon, ComponentType> = {
  account: UserIcon, agents: SubagentsIcon, git: BranchIcon, hook: LightningIcon, program: TerminalIcon,
  rule: HandIcon, sandbox: ShieldKeyholeIcon, server: PlugIcon, settings: SlidersIcon, token: LockIcon, write: PencilIcon,
};

function RowText({ icon, title, note, file, isNew }: ConfirmationRow) {
  const Icon = icons[icon];
  return <>
    <span className="flex h-lh shrink-0 items-center self-start text-ui text-subtle"><Icon /></span>
    <span className="grid min-w-0 flex-1">
      <span className="flex flex-wrap items-center gap-x-2 text-ui text-ink">
        <span className="min-w-0 wrap-anywhere">{title}</span>
        {isNew && <StatusLabel indicator="attention">New</StatusLabel>}
      </span>
      <span className="text-xs text-muted wrap-anywhere">{note}</span>
      {file && <span className="font-mono text-caption text-subtle wrap-anywhere">{file}</span>}
    </span>
  </>;
}

function Row(row: ConfirmationRow) {
  const [open, setOpen] = useState(Boolean(row.open));
  if (!row.runs?.length) return <li className="flex gap-3 px-3 py-2"><RowText {...row} /></li>;
  return <Collapsible open={open} onOpenChange={setOpen} render={<li />}>
    <CollapsibleTrigger className="ui-control flex h-auto w-full items-start gap-3 rounded-surface border-0 bg-transparent px-3 py-2 text-start font-normal after:hidden hover:bg-raised">
      <RowText {...row} />
      <span className="flex h-lh shrink-0 items-center self-start text-ui text-muted"><Chevron open={open} /></span>
    </CollapsibleTrigger>
    <CollapsiblePanel><ul aria-label={`${row.title} in ${row.file ?? 'this folder'}`} className="m-0 grid list-none gap-1 pb-3 ps-10 pe-3 font-mono text-xs text-ink">
      {row.runs.map((line, index) => <li key={index} className="whitespace-pre-wrap wrap-anywhere">{line}</li>)}
    </ul></CollapsiblePanel>
  </Collapsible>;
}

/** What agreeing would let run and why it is asked now, in place of one warning for every folder. */
export function TrustQuestion({ details, reason, groups = [], notice, body }: Confirmation & { reason: string }) {
  return <div className="mt-2 grid gap-4">
    <div className="grid gap-2">
      {details.length > 0 && <ul aria-label="Details" className="m-0 grid list-none gap-1 p-0 font-mono text-xs text-muted">
        {details.map((detail, index) => <li key={detail} className="flex gap-2">
          <span className="flex h-lh shrink-0 items-center text-subtle">{index ? <BlocksIcon /> : <FolderIcon />}</span>
          <span className="min-w-0 wrap-anywhere">{detail}</span>
        </li>)}
      </ul>}
      <ConfirmDescription className="m-0 text-ui text-muted wrap-anywhere">{reason}</ConfirmDescription>
    </div>
    {groups.map(({ label, rows }, index) => <PageGroup key={label} id={`confirmation-group-${index}`} label={label}>
      {rows.length
        ? <ul className="ui-list m-0 list-none p-0">{rows.map((row, position) => <Row key={position} {...row} />)}</ul>
        : <p className="text-xs text-muted">No hooks, MCP servers or allow rules found.</p>}
    </PageGroup>)}
    {notice && <Notice form="line" tone="caution">{notice}</Notice>}
    {body && <p className="text-xs text-subtle">{body}</p>}
  </div>;
}
