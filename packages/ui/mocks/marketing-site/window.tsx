// B: the page is a Yokai window. Visitors' questions are the threads, and the download sits where the message box would.
import { useEffect, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { MessageIcon, PlainButton } from '../../src';
import { Agent, agents, DownloadButton, Face, Links, ReleaseLine, Shot, Wordmark } from './parts';

const questions: { id: string; title: string; ask: string; answer: ReactNode }[] = [
  { id: 'what', title: 'What is Yokai?', ask: 'What is Yokai?', answer: <>
    <p>A Mac app that runs the AI agents you already use in one window. Your files, Git changes, terminal and browser sit beside the conversation.</p>
    <Shot name="changes" className="hero-shot" /></> },
  { id: 'agents', title: 'Which agents work?', ask: 'Which agents can I use?', answer: <>
    <p>These four. Yokai can install each one and open its sign-in for you. It sells no tokens: every agent keeps its own account and settings.</p>
    <ul className="m-0 grid list-none gap-px overflow-hidden rounded-field bg-line p-0 @2xl:grid-cols-2">{agents.map((agent) => <li key={agent.name} className="bg-sidebar p-4 font-semibold"><Agent {...agent} size={20} /></li>)}</ul></> },
  { id: 'approve', title: 'Who approves edits?', ask: 'What happens before an agent changes something?', answer: <>
    <p>You do. By default an agent asks before it edits a file or runs a command, and shows the exact lines. You can let a thread do more. Cursor is the exception: it edits project files without asking. Approvals are not a sandbox.</p>
    <Shot name="approval" crop={[0.3, 0.595, 0.59]} className="aspect-[21/9]" /></> },
  { id: 'several', title: 'Can several work at once?', ask: 'Can several agents work at once?', answer: <>
    <p>Yes. Threads run side by side, and a worktree gives a thread its own copy of the project on its own branch. The sidebar shows which are working and which need you.</p>
    <Shot name="approval" crop={[0, 0, 0.62]} className="aspect-[16/9]" /></> },
  { id: 'data', title: 'Where does my data go?', ask: 'Where does my data go?', answer:
    <p>Threads are saved on your Mac. There is no Yokai account and no cloud sync. What you send an agent goes to that agent’s provider, under your account.</p> },
  { id: 'need', title: 'What do I need?', ask: 'What do I need?', answer:
    <p>A Mac with Apple silicon, and an account with at least one of the agents. Git is optional.</p> },
];

export function WindowPage() {
  const [current, setCurrent] = useState('what');
  const scroller = useRef<HTMLDivElement>(null);
  // The last questions share one screen, so a chosen one stays marked until the visitor scrolls.
  const chosen = useRef(false);
  useEffect(() => {
    const root = scroller.current!;
    const follow = () => {
      if (chosen.current) return;
      const top = root.getBoundingClientRect().top;
      const atEnd = root.scrollTop + root.clientHeight >= root.scrollHeight - 4;
      const passed = questions.filter(({ id }) => root.querySelector(`#ask-${id}`)!.getBoundingClientRect().top - top < 160);
      setCurrent(atEnd ? questions.at(-1)!.id : passed.at(-1)?.id ?? 'what');
    };
    root.addEventListener('scroll', follow, { passive: true });
    const release = () => { chosen.current = false; };
    const moves = ['wheel', 'touchmove', 'pointerdown', 'keydown'] as const;
    for (const move of moves) root.addEventListener(move, release, { passive: true });
    return () => {
      root.removeEventListener('scroll', follow);
      for (const move of moves) root.removeEventListener(move, release);
    };
  }, []);
  const go = (id: string) => {
    chosen.current = true;
    setCurrent(id);
    scroller.current?.querySelector(`#ask-${id}`)?.scrollIntoView({ block: 'start', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
  };
  return <div className="grid h-full grid-cols-1 bg-canvas @3xl:grid-cols-[16.5rem_minmax(0,1fr)]">
    <aside className="hidden border-0 border-e border-solid border-line min-h-0 flex-col bg-sidebar @3xl:flex">
      <div className="flex h-toolbar items-center px-4"><Wordmark /></div>
      <h2 className="m-0 px-4 pt-4 pb-2 text-caption font-semibold text-subtle">Questions</h2>
      <nav aria-label="Questions" className="grid gap-0.5 px-2">{questions.map(({ id, title }) => <PlainButton key={id} onClick={() => go(id)} aria-current={current === id || undefined} className="ask-row"><MessageIcon />{title}</PlainButton>)}</nav>
      <div className="rule-t mt-auto flex h-toolbar items-center gap-4 px-4"><Links /></div>
    </aside>
    <div className="flex min-h-0 min-w-0 flex-col">
      <header className="flex h-toolbar shrink-0 items-center gap-4 px-4 @3xl:hidden"><Wordmark /><span className="ms-auto flex gap-4"><Links /></span></header>
      <div ref={scroller} className="min-h-0 flex-1 overflow-y-auto">
        <main className="mx-auto w-full max-w-3xl px-4 pt-8 pb-8 @3xl:px-8 @3xl:pt-12">
          <Face watch className="size-16" />
          <h1 className="display section-type mt-6 max-w-[18ch]">All your agents in one quiet window</h1>
          {questions.map(({ id, ask, answer }) => <section key={id} id={`ask-${id}`} className="scroll-mt-4 pt-12">
            <h2 className="ms-auto mb-6 w-fit max-w-[80%] rounded-surface bg-raised px-4 py-2 text-ui font-normal">{ask}</h2>
            <div className="flex items-center gap-2 text-xs font-semibold"><Face className="size-4" />Yokai</div>
            <div className="answer mt-3">{answer}</div>
          </section>)}
        </main>
      </div>
      <div className="mx-auto w-full max-w-3xl shrink-0 px-4 pb-4 @3xl:px-8 @3xl:pb-6">
        <div className="flex flex-wrap items-center gap-x-6 gap-y-3 rounded-surface bg-raised p-4">
          <p className="m-0 me-auto max-w-[44ch] text-xs text-muted"><ReleaseLine /></p><DownloadButton large />
        </div>
      </div>
    </div>
  </div>;
}
