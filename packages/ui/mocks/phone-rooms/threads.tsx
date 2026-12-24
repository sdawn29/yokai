import { useState } from 'react';
import { ArchiveIcon, BlocksIcon, Button, ComposeIcon, EllipsisIcon, FolderAddIcon, FolderIcon, IconButton, PinIcon, SearchIcon, SettingsIcon } from '../../src';
import { Logo } from './agents';
import type { Agent } from './agents';
import { Face, useUi, Tap } from './kit';
import type { Mood, Phase } from './kit';

const live: { title: string; mood: Mood; state: string; tone: string; phase: Phase }[] = [
  { title: 'Fix login redirect', mood: 'needs', state: 'Needs you', tone: 'text-caution', phase: 'approval' },
  { title: 'Export to CSV', mood: 'working', state: 'Working', tone: 'text-info', phase: 'working' },
  { title: 'Rename settings', mood: 'done', state: 'New reply', tone: 'text-positive', phase: 'done' },
  { title: 'Flaky upload test', mood: 'failed', state: 'Failed', tone: 'text-danger', phase: 'done' },
];
const threads: { title: string; last: string; time: string; project: string; agent: Agent; pinned?: boolean }[] = [
  { title: 'Release checklist', last: 'Version bumped. The notes still need a review.', time: '9:12', project: 'web-app', agent: 'claude', pinned: true },
  { title: 'Rate limit the search route', last: 'Added a limit of 30 requests a minute per user.', time: 'Yesterday', project: 'api', agent: 'codex' },
  { title: 'Why is the build slow?', last: 'Most of the time goes to type checking the tests.', time: 'Yesterday', project: 'web-app', agent: 'claude' },
  { title: 'Move images to the CDN', last: 'All 48 images load from the new address.', time: 'Monday', project: 'web-app', agent: 'cursor' },
  { title: 'Plan the team offsite', last: 'Three places fit the budget and the dates.', time: 'Monday', project: 'No project', agent: 'grok' },
  { title: 'Clean up old migrations', last: 'Seven can go. Two are still used by staging.', time: '18 Dec', project: 'api', agent: 'codex' },
];

export function Threads() {
  const { go, open, setPhase, setProject } = useUi();
  const [project, pick] = useState('All');
  const shown = threads.filter((thread) => project === 'All' || thread.project === project);
  const enter = (phase: Phase) => { setPhase(phase); go('chat'); };
  return <>
    <div className="fade-status absolute inset-0 overflow-y-auto overscroll-contain pb-32 pt-(--top)">
      <header className="flex items-start gap-1 ps-5 pe-2 pt-2">
        <div className="min-w-0 flex-1">
          <h1 className="text-title font-semibold tracking-tight">Threads</h1>
          <Tap onClick={() => open('mac')} className="flex min-h-6 items-center gap-2 border-0 bg-transparent p-0 text-xs text-muted">
            <span aria-hidden="true" className="size-2 rounded-sm bg-positive" />Connected to Mac mini</Tap>
        </div>
        <IconButton label="Extensions" onClick={() => open('extensions')}><BlocksIcon size={22} /></IconButton>
        <IconButton label="Settings" onClick={() => open('settings')}><SettingsIcon size={22} /></IconButton>
      </header>

      <ul aria-label="Happening now" className="grid grid-cols-4 gap-1 px-3 pb-2 pt-5">
        {live.map(({ title, mood, state, tone, phase }) => <li key={title}>
          <Tap onClick={() => enter(phase)} className="ui-press grid w-full justify-items-center gap-2 rounded-surface border-0 bg-transparent px-1 py-2 text-center text-ink active:bg-ink/5">
            <Face mood={mood} size={60} />
            <span className="grid"><span className="text-caption leading-4">{title}</span><span className={`text-caption ${tone}`}>{state}</span></span>
          </Tap>
        </li>)}
      </ul>

      <div className="sideways flex gap-2 px-5 py-3">
        {['All', 'web-app', 'api', 'No project'].map((name) => <Tap key={name} aria-pressed={project === name} onClick={() => pick(name)}
          className={`h-9 shrink-0 rounded-control border-0 px-3 text-xs ${project === name ? 'bg-ink font-semibold text-canvas' : 'bg-ink/6 text-muted'}`}>{name}</Tap>)}
        <Tap aria-label="Add project" onClick={() => open('folder')} className="grid h-9 w-11 shrink-0 place-items-center rounded-control border-0 bg-ink/6 text-muted"><FolderAddIcon size={18} /></Tap>
      </div>

      {project !== 'All' && project !== 'No project' && <Tap onClick={() => { setProject(project); open('project'); }} className="flex min-h-12 w-full items-center gap-3 border-0 bg-transparent px-5 text-start text-xs text-muted">
        <FolderIcon size={18} />~/Developer/{project}</Tap>}
      <ul className="ps-5">
        {shown.map(({ title, last, time, agent, pinned }) => <li key={title} className="rule-b flex items-start last:border-0">
          <Tap onClick={() => enter('done')} onContextMenu={(event) => { event.preventDefault(); open('thread'); }}
            className="grid min-w-0 flex-1 gap-1 rounded-none border-0 bg-transparent py-3 text-start text-ink">
            <span className="flex min-w-0 items-center gap-2 text-ui"><span className="truncate font-medium">{title}</span>{pinned && <PinIcon size={14} className="shrink-0 text-subtle" aria-label="Pinned" />}
              <span className="ms-auto shrink-0 text-caption text-subtle">{time}</span></span>
            <span className="flex min-w-0 items-center gap-2 text-xs text-muted"><Logo agent={agent} size={14} /><span className="truncate">{last}</span></span>
          </Tap>
          <IconButton label={`Actions for ${title}`} onClick={() => open('thread')}><EllipsisIcon size={18} /></IconButton>
        </li>)}
        <li><Tap className="flex min-h-14 items-center gap-3 border-0 bg-transparent p-0 text-ui text-muted"><ArchiveIcon size={18} />12 archived</Tap></li>
      </ul>
    </div>
    <div className="absolute inset-x-3 bottom-(--bottom) flex gap-2">
      <Tap onClick={() => open('search')} className="glass flex h-13 min-w-0 flex-1 items-center gap-3 rounded-overlay px-4 text-ui text-muted"><SearchIcon size={20} />Search</Tap>
      <Button variant="primary" aria-label="New thread" onClick={() => enter('new')} className="size-13 shrink-0 rounded-overlay p-0 shadow-overlay"><ComposeIcon size={22} /></Button>
    </div>
  </>;
}
