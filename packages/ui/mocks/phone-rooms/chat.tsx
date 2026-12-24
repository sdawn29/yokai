import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import {
  ArrowUpIcon, BranchIcon, Button, CheckIcon, ChevronDownIcon, ChevronRightIcon, CopyButton, FileTypeIcon, FolderIcon, ForkIcon,
  IconButton, ImageIcon, PanelLeftOpenIcon, PanelRightOpenIcon, PencilIcon, PlusIcon, StopIcon, SubagentsIcon, TerminalIcon, FileTextIcon, ListChecksIcon,
} from '../../src';
import { agents, Logo } from './agents';
import { Face, Float, levels, useUi, Tap } from './kit';
import type { Phase } from './kit';

const Said = ({ children, image }: { children: ReactNode; image?: string }) => <div className="ms-10 grid justify-items-end gap-2">
  {image && <span className="flex items-center gap-2 rounded-surface bg-ink/6 px-3 py-2 text-xs text-muted"><ImageIcon size={18} />{image}</span>}
  <p className="rounded-[1.25rem] rounded-ee-md bg-raised px-4 py-2 text-chat">{children}</p>
</div>;

function Work({ icon, label, rows }: { icon: ReactNode; label: string; rows: [ReactNode, string, string, ReactNode?][] }) {
  const [shown, show] = useState(false);
  return <div>
    <Tap aria-expanded={shown} onClick={() => show(!shown)} className="flex min-h-11 w-full items-center gap-3 border-0 bg-transparent p-0 text-start text-xs text-muted aria-expanded:text-ink">
      {icon}<span className="min-w-0 truncate">{label}</span><ChevronRightIcon size={14} className={`shrink-0 transition-transform ${shown ? 'rotate-90' : ''}`} />
    </Tap>
    {shown && <ul className="appear ms-2 grid border-0 border-s border-solid border-thread ps-5">
      {rows.map(([icon, verb, target, end]) => <li key={target} className="flex min-h-10 min-w-0 items-center gap-2 text-xs text-muted">{icon}{verb}<code className="min-w-0 truncate text-subtle">{target}</code>{end}</li>)}
    </ul>}
  </div>;
}

function ChangedFiles() {
  const { show, go } = useUi();
  const files: [string, string, number, number][] = [['session.ts', 'src/auth', 9, 4], ['session.test.ts', 'test/auth', 26, 0]];
  return <section className="overflow-hidden rounded-surface border border-solid border-line bg-inset">
    <header className="rule-b flex min-h-12 items-center gap-2 px-4 text-xs"><span className="font-semibold">2 changed files</span><span className="text-positive">+35</span><span className="text-danger">−4</span>
      <Button variant="ghost" className="ms-auto -me-3 text-xs" onClick={() => { show('changes'); go('workspace'); }}>Review</Button></header>
    {files.map(([name, folder, add, cut]) => <Tap key={name} onClick={() => { show('changes'); go('workspace'); }} className="flex min-h-12 w-full items-center gap-3 rounded-none border-0 bg-transparent px-4 text-start text-xs text-ink">
      <FileTypeIcon path={name} size={18} /><span className="min-w-0 flex-1 truncate">{name} <span className="text-subtle">{folder}</span></span><span className="text-positive">+{add}</span>{cut > 0 && <span className="text-danger">−{cut}</span>}
    </Tap>)}
  </section>;
}

function Conversation() {
  const { phase, sent } = useUi();
  const end = useRef<HTMLDivElement>(null);
  useEffect(() => { const box = end.current!.parentElement!.parentElement!; box.scrollTop = box.scrollHeight; }, [phase, sent.length]);
  return <div className="fade absolute inset-0 overflow-y-auto overscroll-contain">
    <div className={`grid min-h-full grid-cols-[minmax(0,1fr)] content-end gap-4 px-5 pt-28 ${phase === 'done' || phase === 'offline' ? 'pb-44' : phase === 'working' ? 'pb-56' : phase === 'approval' ? 'pb-76' : 'pb-104'}`}>
      <Said image="blank-page.png">After signing in I land on a blank page. Can you fix it?</Said>
      <p className="text-chat">I can reproduce it. The redirect in <code>signIn</code> runs before the session is saved, so the next page loads signed out and shows nothing.</p>
      <Work icon={<PencilIcon size={18} />} label="Read 2 files, edited 2 files" rows={[
        [<FileTextIcon key="a" size={16} />, 'Read', 'src/auth/session.ts'], [<FileTextIcon key="b" size={16} />, 'Read', 'src/routes/login.ts'],
        [<PencilIcon key="c" size={16} />, 'Edit', 'src/auth/session.ts', <span key="d" className="text-positive">+9</span>], [<PencilIcon key="e" size={16} />, 'Edit', 'test/auth/session.test.ts', <span key="f" className="text-positive">+26</span>],
      ]} />
      <p className="text-chat">The redirect now waits for the save. I also added a test for it{phase === 'approval' ? ', and I’d like to run it.' : '.'}</p>
      {(phase === 'done' || phase === 'offline' || sent.length > 0) && <>
        <Work icon={<TerminalIcon size={18} />} label="Ran 1 command" rows={[[<TerminalIcon key="a" size={16} />, 'Run', 'npm test -- auth']]} />
        <p className="text-chat">All 12 tests pass. Signing in takes you to the page you came from.</p>
        <ChangedFiles />
        <div className="-ms-3 flex items-center"><CopyButton label="Copy reply" onCopy={() => Promise.resolve()} /><IconButton label="Fork conversation"><ForkIcon size={18} /></IconButton><span className="ms-1 text-caption text-subtle">1m 24s</span></div>
      </>}
      {sent.map((text, index) => <Said key={index}>{text}</Said>)}
      {sent.length > 0 && phase === 'done' && <p className="appear text-chat">Done. Nothing else in the project depended on the old order.</p>}
      <div ref={end} />
    </div>
  </div>;
}

function Header() {
  const { go, open, phase, project } = useUi();
  const fresh = phase === 'new';
  return <header className="absolute inset-x-3 top-(--top) z-10 flex items-center justify-between gap-2">
    <Float><IconButton label="Threads" dot={phase === 'approval' ? undefined : 'caution'} onClick={() => go('threads')}><PanelLeftOpenIcon size={22} /></IconButton></Float>
    {!fresh && <Float className="min-w-0"><Tap onClick={() => open('thread')} className="grid h-11 min-w-0 content-center justify-items-center border-0 bg-transparent px-4 text-ink">
      <span className="flex max-w-full items-center gap-1 text-xs font-semibold leading-4"><span className="truncate">Fix login redirect</span><ChevronDownIcon size={12} className="shrink-0" /></span>
      <span className="text-caption leading-4 text-subtle">{project}</span>
    </Tap></Float>}
    <Float><IconButton label="Workspace" onClick={() => go('workspace')}><PanelRightOpenIcon size={22} /></IconButton></Float>
  </header>;
}

const steps = ['Thinking', 'Reading login.ts', 'Running npm test'];
function Live() {
  const { open, show, go } = useUi();
  const [second, tick] = useState(0);
  useEffect(() => { const timer = setInterval(() => tick((value) => value + 1), 1000); return () => clearInterval(timer); }, []);
  return <div className="flex items-center gap-1 ps-2">
    <Tap onClick={() => open('summary')} className="flex min-h-11 min-w-0 flex-1 items-center gap-3 border-0 bg-transparent p-0 ps-1 text-start text-xs text-ink">
      <Face mood="working" size={26} /><span className="min-w-0 flex-1 truncate" aria-live="polite">{steps[Math.min(2, Math.floor(second / 2))]}</span><span className="tabular-nums text-subtle">0:{String(second).padStart(2, '0')}</span>
    </Tap>
    <IconButton label="2 subagents running" onClick={() => { show('subagents'); go('workspace'); }}><SubagentsIcon size={20} /></IconButton>
  </div>;
}

function Compose() {
  const { phase, open, access, model, plan, send, setPhase, project } = useUi();
  const [text, type] = useState('');
  const field = useRef<HTMLTextAreaElement>(null);
  const level = levels[access];
  const working = phase === 'working';
  useLayoutEffect(() => { const box = field.current!; box.style.height = 'auto'; box.style.height = `${Math.min(box.scrollHeight, 150)}px`; }, [text]);
  const submit = () => { if (text.trim()) { send(text.trim()); type(''); } };
  return <div className="grid p-2">
    {working && <Live />}
    {phase === 'new' && <div className="flex gap-2 px-1 pb-1 pt-1">
      <Tap onClick={() => open('project')} className="flex h-9 min-w-0 items-center gap-2 rounded-control border-0 bg-ink/6 px-3 text-xs text-muted"><FolderIcon size={16} />{project}</Tap>
      <Tap onClick={() => open('branch')} className="flex h-9 min-w-0 items-center gap-2 rounded-control border-0 bg-ink/6 px-3 text-xs text-muted"><BranchIcon size={16} />main</Tap>
    </div>}
    <textarea ref={field} rows={1} value={text} onChange={(event) => type(event.target.value)} aria-label="Message" placeholder={phase === 'new' ? 'Ask anything' : working ? 'Steer this reply' : 'Reply'}
      className="w-full resize-none border-0 bg-transparent px-3 py-2 text-chat text-ink outline-none placeholder:text-subtle" />
    <div className="flex items-center">
      <IconButton label="Add" onClick={() => open('add')}><PlusIcon size={22} /></IconButton>
      <Tap onClick={() => open('model')} aria-label={`Model, ${agents.claude.name} ${model}`} className="flex h-11 min-w-0 items-center gap-2 rounded-control border-0 bg-transparent px-2 text-xs text-muted"><Logo agent="claude" /><span className="truncate">{model}</span></Tap>
      <Tap onClick={() => open('access')} aria-label={`Access, ${level.label}`} className={`flex h-11 items-center gap-2 rounded-control border-0 bg-transparent px-2 text-xs ${access === 'ask' ? 'text-muted' : level.tone}`}><level.icon size={18} />{level.label}</Tap>
      {plan && <span className="grid size-11 place-items-center text-info" title="Plan mode is on"><ListChecksIcon size={18} aria-label="Plan mode is on" /></span>}
      {working && !text ? <Button variant="danger" aria-label="Stop response" onClick={() => setPhase('done')} className="ms-auto size-11 shrink-0 rounded-field p-0"><StopIcon size={20} /></Button>
        : <Button variant="primary" aria-label="Send message" disabled={!text.trim()} onClick={submit} className="ms-auto size-11 shrink-0 rounded-field p-0"><ArrowUpIcon size={22} /></Button>}
    </div>
  </div>;
}

/** What the agent waits for, with the face that asks. */
function Ask({ title, detail, children, actions }: { title: string; detail: string; children?: ReactNode; actions: ReactNode }) {
  return <div className="grid grid-cols-[minmax(0,1fr)] gap-4 p-4">
    <div className="flex items-center gap-3"><Face mood="needs" size={40} /><div className="min-w-0"><h2 className="text-heading font-semibold">{title}</h2><p className="text-xs text-muted">{detail}</p></div></div>
    {children}
    <div className="flex gap-2 *:h-12 *:rounded-field">{actions}</div>
  </div>;
}

function Approval() {
  const { setPhase } = useUi();
  return <Ask title="Run this command?" detail="Claude Code, in web-app" actions={<>
    <Button variant="secondary" className="flex-1" onClick={() => setPhase('done')}>Deny</Button><Button variant="primary" className="flex-[1.6]" onClick={() => setPhase('working')}>Allow once</Button></>}>
    <pre className="sideways rounded-field bg-ink/6 px-4 py-3 font-mono"><span className="text-subtle">$ </span>npm test -- auth</pre>
  </Ask>;
}

function Question() {
  const { setPhase } = useUi();
  const [choice, choose] = useState(0);
  return <Ask title="Where should people land?" detail="Question 1 of 2" actions={<>
    <Button variant="secondary" className="flex-1" onClick={() => setPhase('working')}>Skip</Button><Button variant="primary" className="flex-[1.6]" onClick={() => setPhase('working')}>Next</Button></>}>
    <div role="group" aria-label="Answers" className="grid gap-1">
      {[['The page they came from', 'Falls back to Home'], ['Always Home', 'Simplest to explain'], ['Something else', 'Write your own answer']].map(([label, detail], index) =>
        <Tap key={label} aria-pressed={choice === index} onClick={() => choose(index)} className="flex min-h-14 items-center gap-3 rounded-field border-0 bg-transparent px-3 text-start text-ink aria-pressed:bg-ink/8">
          <span className="grid min-w-0 flex-1"><span className="text-ui">{label}</span><span className="text-xs text-subtle">{detail}</span></span>{choice === index && <CheckIcon size={20} />}</Tap>)}
    </div>
  </Ask>;
}

function Plan() {
  const { setPhase } = useUi();
  return <Ask title="Ready to start?" detail="Claude Code wrote a plan" actions={<>
    <Button variant="secondary" className="flex-1" onClick={() => setPhase('done')}>Keep planning</Button><Button variant="primary" className="flex-1" onClick={() => setPhase('working')}>Approve plan</Button></>}>
    <ol className="grid gap-3 rounded-field bg-ink/6 p-4 text-xs">
      {['Save the session before redirecting', 'Send people back to the page they came from', 'Test signing in from a deep link'].map((step, index) => <li key={step} className="flex gap-3"><span className="text-subtle">{index + 1}</span>{step}</li>)}
    </ol>
  </Ask>;
}

const Offline = () => {
  const { setPhase } = useUi();
  return <div className="flex items-center gap-3 p-4"><Face mood="asleep" size={40} /><div className="min-w-0 flex-1"><h2 className="text-ui font-semibold">Can’t reach your Mac</h2><p className="text-xs text-muted">Check that it’s awake and on this Wi-Fi.</p></div>
    <Button variant="secondary" onClick={() => setPhase('done')}>Try again</Button></div>;
};

const faces: Partial<Record<Phase, () => ReactNode>> = { approval: Approval, question: Question, plan: Plan, offline: Offline };

/** The island holds whatever comes next: your message, the agent's progress or its question. It changes shape between them. */
function Island() {
  const { phase } = useUi();
  const box = useRef<HTMLDivElement>(null);
  const height = useRef<number>(undefined);
  const Shown = faces[phase] ?? Compose;
  useLayoutEffect(() => {
    const now = box.current!.offsetHeight;
    if (height.current && height.current !== now && !matchMedia('(prefers-reduced-motion: reduce)').matches) {
      box.current!.animate([{ height: `${height.current}px` }, { height: `${now}px` }], { duration: 380, easing: 'cubic-bezier(0.32, 0.72, 0, 1)' });
    }
    height.current = now;
  }, [phase]);
  return <div ref={box} className="glass absolute inset-x-3 bottom-(--bottom) z-10 overflow-hidden rounded-[1.625rem]"><div key={phase} className="appear"><Shown /></div></div>;
}

export function Chat() {
  const { phase } = useUi();
  return <>
    {phase === 'new' ? <div className="absolute inset-0 grid place-content-center justify-items-center gap-6 pb-36 text-center">
      <Face size={88} follow /><h1 className="text-title font-semibold tracking-tight">What’s next?</h1></div> : <Conversation />}
    <Header /><Island />
  </>;
}
