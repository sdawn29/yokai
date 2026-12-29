// C: one screen and nothing below it. The facts on the left, a close look at a real window running off the right edge.
import { useState } from 'react';
import { Segments } from '../../src';
import { Agent, agents, DownloadButton, Links, ReleaseLine, Shot, Wordmark } from './parts';
import type { ShotName } from './parts';

const views = [{ value: 'several', label: 'Run several' }, { value: 'approve', label: 'Approve' }, { value: 'review', label: 'Review' }] as const;
type View = (typeof views)[number]['value'];
const pictures: Record<View, { name: ShotName; crop: [number, number, number] }> = {
  several: { name: 'changes', crop: [0, 0, 0.62] }, approve: { name: 'approval', crop: [0.3, 0.2, 0.59] }, review: { name: 'changes', crop: [0.6195, 0, 0.3805] },
};
const rows = [
  ['Accounts', 'Your own, with each agent’s provider'],
  ['Threads', 'Saved on your Mac, with no cloud sync'],
  ['Edits', 'Asked about first by default, except in Cursor'],
  ['Beside the chat', 'Files, Git, terminal, browser, pull requests'],
] as const;

export function Sheet() {
  const [view, setView] = useState<View>('several');
  return <div className="grid min-h-full bg-canvas @4xl:grid-cols-[minmax(24rem,5fr)_7fr]">
    <div className="flex flex-col gap-12 p-6 @4xl:p-12">
      <header className="flex items-center gap-6"><Wordmark /><nav aria-label="Site" className="ms-auto flex gap-6"><Links /></nav></header>
      <main className="my-auto">
        <h1 className="display sheet-type max-w-[13ch]">All your agents in one quiet window</h1>
        <ul className="m-0 mt-6 flex list-none flex-wrap gap-x-6 gap-y-2 p-0 text-ui">{agents.map((agent) => <li key={agent.name}><Agent {...agent} /></li>)}</ul>
        <div className="mt-8"><DownloadButton large /></div>
        <p className="mt-4 text-xs text-subtle"><ReleaseLine /></p>
      </main>
      <dl className="m-0">{rows.map(([name, text]) => <div key={name} className="rule-t grid gap-x-4 py-3 text-ui @lg:grid-cols-[8rem_1fr]"><dt className="text-subtle">{name}</dt><dd className="m-0">{text}</dd></div>)}</dl>
    </div>
    <div className="flex min-w-0 flex-col gap-6 overflow-hidden bg-sidebar p-6 @4xl:py-12 @4xl:ps-12 @4xl:pe-0">
      <Segments<View> label="Picture" value={view} options={views} onChange={setView} />
      <Shot {...pictures[view]} className="bleed" />
    </div>
  </div>;
}
