import { useState } from 'react';
import { Tabs, TabsList, TabsPanel, TabsTab } from '@ui-sdk/react/tabs';
import { Agents } from './agents';
import { DownloadButton, ReleaseLine } from './download';
import { Face } from './face';
import type { Mood } from './face';
import { repository } from './repository';
import { Shot } from './shot';
import type { Crop, ShotName } from './shot';

const moods: { mood: Mood; name: string; text: string; shot: ShotName; crop: Crop }[] = [
  { mood: 'working', name: 'Working', shot: 'changes', crop: [0, 0, 0.62],
    text: 'Run several threads at once, each with the agent you choose. Give one its own worktree and it stays out of the others’ files.' },
  { mood: 'needs', name: 'Needs you', shot: 'approval', crop: [0.3, 0.33, 0.59],
    text: 'By default an agent asks before it edits a file or runs a command, and you see the exact lines. Cursor is the exception: it edits project files without asking.' },
  { mood: 'done', name: 'Done', shot: 'changes', crop: [0.6195, 0, 0.3805],
    text: 'Read the diff beside the reply, then commit, push or open a pull request. Undo puts back what a turn changed.' },
  { mood: 'rest', name: 'Resting', shot: 'new', crop: [0.21, 0.1, 0.56],
    text: 'Threads are saved on your Mac. There is no Yokai account and no cloud sync.' },
];

const facts = [
  ['Your accounts', 'Yokai sells no tokens. Each agent signs in to its own provider and keeps its own settings.'],
  ['Your tools', 'Connect an MCP server once and use it with every agent. A server is code you trust, so Yokai asks before calls.'],
  ['Your phone', 'Pair a phone on the same network to follow threads and answer approvals.'],
  ['Your repositories', 'Review, comment on, approve and create pull requests on GitHub and GitLab.'],
] as const;

export function Page() {
  const [mood, setMood] = useState<Mood>('working');
  const [awake, setAwake] = useState(false);
  return <div className="site">
    <header className="site-width flex h-16 items-center gap-6">
      <Wordmark /><nav aria-label="Site" className="ms-auto flex items-center gap-6"><Links /></nav>
    </header>
    <main>
      <section className="site-width flex flex-col items-center pt-12 text-center md:pt-16">
        <Face watch className="size-24 md:size-32" />
        <h1 className="display hero-type mt-8 max-w-[16ch]">All your agents in one quiet window</h1>
        <p className="lead mt-6 max-w-[54ch]">Yokai is a Mac app for Claude Code, Codex, Grok Build and Cursor. Your files, Git changes, terminal and browser sit beside the conversation.</p>
        <div className="mt-8"><DownloadButton /></div>
        <p className="mt-4 text-xs text-balance text-subtle"><ReleaseLine /></p>
      </section>
      <div className="site-width mt-16"><Shot name="changes" className="hero-shot" /></div>

      <section className="site-width mt-24 md:mt-32" aria-labelledby="moods">
        <h2 id="moods" className="display section-type max-w-[20ch]">One look tells you how it is going</h2>
        <Tabs value={mood} onValueChange={(value) => setMood(value as Mood)} orientation="vertical" className="mt-12 grid items-start gap-8 lg:grid-cols-[20rem_minmax(0,1fr)] lg:gap-12">
          <TabsList aria-label="What the face means" className="mood-list">
            {moods.map(({ mood: value, name, text }) => <TabsTab key={value} value={value} className="mood">
              <Face mood={value} className="size-10" />
              <span className="grid gap-1 text-start"><span className="text-heading font-semibold text-ink">{name}</span>
                <span className="text-ui font-normal text-muted">{text}</span></span>
            </TabsTab>)}
          </TabsList>
          {moods.map(({ mood: value, shot, crop }) => <TabsPanel key={value} value={value} className="mood-panel order-first lg:order-none">
            <Shot name={shot} crop={crop} className="aspect-[4/3]" />
          </TabsPanel>)}
        </Tabs>
      </section>

      <section className="site-width mt-24 md:mt-32" aria-labelledby="yours">
        <h2 id="yours" className="display section-type max-w-[20ch]">It brings the agents. The rest is yours.</h2>
        <Agents />
        <dl className="m-0 mt-12 grid gap-x-12 md:grid-cols-2">{facts.map(([name, text]) => <div key={name} className="fact">
          <dt className="text-heading font-semibold">{name}</dt><dd className="m-0 mt-1 max-w-[48ch] text-ui text-muted">{text}</dd>
        </div>)}</dl>
      </section>

      <section className="site-width mt-24 flex flex-col items-center pb-24 text-center md:mt-32" onPointerEnter={() => setAwake(true)} onPointerLeave={() => setAwake(false)} onFocus={() => setAwake(true)} onBlur={() => setAwake(false)}>
        <Face mood={awake ? 'rest' : 'asleep'} className="size-20" />
        <h2 className="display section-type mt-6">Wake it up</h2>
        <div className="mt-8"><DownloadButton /></div>
        <p className="mt-4 text-xs text-balance text-subtle"><ReleaseLine /></p>
      </section>
    </main>
    <Footer />
  </div>;
}

function Footer() {
  return <footer className="rule-t"><div className="site-width flex min-h-16 flex-wrap items-center gap-x-6 gap-y-2 py-4 text-xs text-subtle">
    <span className="me-auto">Signed, and notarized by Apple. To update, download the newer version.</span><Links />
  </div></footer>;
}

function Wordmark() {
  return <span className="inline-flex items-center gap-2"><Face className="size-5" /><span className="display text-heading leading-none">yokai</span></span>;
}

function Links() {
  return <><a className="quiet-link" href={`${repository}/blob/main/docs/user/README.md`}>Guide</a><a className="quiet-link" href={repository}>GitHub</a></>;
}
