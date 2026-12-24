// What the three phone variations share, so that only their navigation differs.
import { useEffect, useState } from 'react';
import type { ReactNode } from 'react';
import {
  ArrowDownIcon, ArrowLeftIcon, ArrowRightIcon, ArrowUpIcon, BaseButton, Button, Card, ChevronLeftIcon, ChevronRightIcon, CopyIcon,
  FileTextIcon, FolderIcon, GhostIcon, IconButton, LockIcon, PlusIcon, Segments, TriangleAlertIcon,
} from '../src';

/** A screen's top bar: where back goes, the title, and at most two actions. */
export function Bar({ back, title, detail, children }: { back?: () => void; title: string; detail?: string; children?: ReactNode }) {
  return <header className="rule-b flex h-12 shrink-0 items-center gap-1 px-2">
    {back ? <IconButton label="Back" onClick={back}><ChevronLeftIcon /></IconButton> : <span className="w-control" />}
    <div className="grid min-w-0 flex-1 justify-items-center">
      <h2 className="max-w-full truncate text-chat font-semibold">{title}</h2>
      {detail && <p className="max-w-full truncate text-caption text-subtle">{detail}</p>}
    </div>
    {children ?? <span className="w-control" />}
  </header>;
}

/** The whole row is the target. */
export function Row({ icon, label, detail, end, onClick }: { icon?: ReactNode; label: string; detail?: string; end?: ReactNode; onClick?: () => void }) {
  return <li className="ui-row p-0!">
    <BaseButton onClick={onClick} className="flex min-h-12 w-full min-w-0 items-center gap-3 border-0 bg-transparent px-3 py-2 text-start text-chat text-ink active:bg-selected">
      {icon && <span className="shrink-0 text-subtle">{icon}</span>}
      <span className="grid min-w-0 flex-1"><span className="truncate">{label}</span>{detail && <span className="truncate text-xs text-subtle">{detail}</span>}</span>
      {end ?? <ChevronRightIcon className="shrink-0 text-subtle" />}
    </BaseButton>
  </li>;
}

export const Group = ({ label, children }: { label?: string; children: ReactNode }) => <section className="grid gap-2">
  {label && <h3 className="ui-group-label px-3">{label}</h3>}<ul className="ui-list">{children}</ul>
</section>;

export const Body = ({ children }: { children: ReactNode }) => <div className="grid min-h-0 flex-1 content-start gap-4 overflow-auto overscroll-contain p-4">{children}</div>;

export const chip = (icon: ReactNode, label: string) => <span className="ui-chip inline-flex h-control items-center gap-2 rounded-control px-2 text-xs text-muted">{icon}{label}</span>;

export function Composer({ fresh }: { fresh?: boolean }) {
  return <div className="shrink-0 px-3 pb-6 pt-2">
    <div className="flex gap-1 overflow-x-auto pb-2 [scrollbar-width:none]">{fresh && chip(<FolderIcon />, 'web-app')}{chip(<GhostIcon />, 'Mock agent')}{chip(<LockIcon />, 'Ask')}</div>
    <div className="ui-squircle flex items-center gap-2 rounded-surface border border-solid border-line bg-sidebar p-2">
      <IconButton label="Add"><PlusIcon /></IconButton>
      <span className="min-w-0 flex-1 text-chat text-subtle">{fresh ? 'Ask anything' : 'Reply'}</span>
      <Button variant="primary" aria-label="Send message" className="size-8 shrink-0 p-0"><ArrowUpIcon /></Button>
    </div>
  </div>;
}

export const code = (lines: [string, string][]) => <pre className="min-h-0 flex-1 overflow-auto py-2 font-mono text-xs leading-5">{lines.map(([tone, text], index) => <span key={index} className={`block px-3 ${tone}`}>{text}</span>)}</pre>;

export const source = code([['', 'export async function signIn(user) {'], ['', '  const session = create(user);'], ['', '  await save(session);'], ['', '  redirect(session.next);'], ['', '}']]);
export const diff = code([['text-subtle', '@@ src/auth/session.ts'], ['bg-danger/10', '-  redirect(session.next);'], ['', '   await save(session);'], ['bg-positive/10', '+  redirect(session.next);']]);
export const shell = code([['', 'mac-mini:web-app$ npm test -- auth'], ['text-muted', '  12 passing'], ['', 'mac-mini:web-app$ ']]);

export const keys = <div className="rule-t flex shrink-0 gap-1 px-2 py-2" role="group" aria-label="Terminal keys">
  {([['Escape', 'Esc'], ['Tab', 'Tab'], ['Control', 'Ctrl'], ['Left arrow', <ArrowLeftIcon />], ['Up arrow', <ArrowUpIcon />], ['Down arrow', <ArrowDownIcon />], ['Right arrow', <ArrowRightIcon />]] as const)
    .map(([name, face]) => <Button key={name} aria-label={name} variant="secondary" className="h-12 min-w-0 flex-1 px-0">{face}</Button>)}
</div>;

export const fileList = (open: () => void) => <Group label="src / auth">
  <Row icon={<FileTextIcon />} label="session.ts" onClick={open} />
  <Row icon={<FileTextIcon />} label="login.ts" onClick={open} />
  <Row icon={<FolderIcon />} label="test" />
</Group>;

/** The conversation itself, the same in every variation. */
export function Messages() {
  const read = (name: string) => <p className="flex min-w-0 items-center gap-2 text-ui text-muted"><FileTextIcon className="shrink-0 text-subtle" /><span className="min-w-0 truncate">{name}</span><ChevronRightIcon className="shrink-0 text-subtle" /></p>;
  return <div className="grid min-h-0 flex-1 content-end gap-3 overflow-auto p-4">
    <p className="ui-squircle ms-8 justify-self-end rounded-surface bg-raised px-3 py-2 text-chat">After signing in I land on a blank page. Fix it.</p>
    <p className="text-chat">The redirect runs before the session is saved. I’ll move it after the save and run the tests.</p>
    {read('Read src/auth/session.ts')}{read('Edit src/auth/session.ts')}
    <span className="flex gap-1"><IconButton label="Copy reply"><CopyIcon /></IconButton></span>
  </div>;
}

export const approvalCard = <div className="shrink-0 px-2 pb-4">
  <Card dock label="Approval required" icon={<TriangleAlertIcon className="shrink-0 text-caution" />} title="Run this command?"
    footer={<div className="grid w-full grid-cols-2 gap-2"><Button variant="secondary" className="h-12">Deny</Button><Button variant="primary" className="h-12">Allow once</Button><Button variant="ghost" className="col-span-2 h-12">Allow all edits</Button></div>}>
    <pre className="rule-t overflow-auto px-3 py-2 font-mono text-xs leading-5">$ npm test -- auth</pre>
  </Card>
</div>;

/** A panel that comes up from the bottom over whatever is behind it. */
export function Sheet({ label, close, tall, full, resize, children }: {
  label: string; close: () => void; tall?: boolean; full?: boolean; resize?: () => void; children: ReactNode;
}) {
  return <>
    <button aria-label="Close" onClick={close} className="absolute inset-0 border-0 bg-black/50" />
    <div role="dialog" aria-label={label} className={`rise ui-squircle absolute inset-x-0 bottom-0 flex flex-col overflow-hidden rounded-t-overlay bg-sidebar pb-4 ${full ? 'top-0' : tall ? 'top-12' : 'max-h-full'}`}>
      {resize ? <button aria-label={full ? 'Shrink panel' : 'Fill the screen'} onClick={resize} className="flex h-6 shrink-0 items-center justify-center border-0 bg-transparent"><span className="h-1 w-8 rounded-md bg-edge" /></button>
        : <span aria-hidden="true" className="my-2 h-1 w-8 shrink-0 self-center rounded-md bg-edge" />}
      {children}
    </div>
  </>;
}

/** The page around the phone: a scene picker and the theme. */
export function Stage<Scene extends string>({ title, scenes, first, children }: {
  title: string; scenes: Record<Scene, string>; first: Scene; children: (scene: Scene, go: (scene: Scene) => void) => ReactNode;
}) {
  const [scene, setScene] = useState<Scene>(first);
  const [theme, setTheme] = useState<'dark' | 'light'>('dark');
  useEffect(() => { document.documentElement.dataset.theme = theme; }, [theme]);
  return <main className="grid min-h-screen grid-cols-[minmax(0,1fr)] content-start gap-4 p-4 text-ui">
    <div className="flex flex-wrap items-center gap-2"><h1 className="text-title font-semibold">{title}</h1><span className="flex-1" />
      <Segments label="Theme" value={theme} options={[{ value: 'dark', label: 'Dark' }, { value: 'light', label: 'Light' }]} onChange={setTheme} />
      <div className="w-full *:h-auto *:flex-wrap"><Segments label="Scene" value={scene} options={(Object.keys(scenes) as Scene[]).map((value) => ({ value, label: scenes[value] }))} onChange={setScene} /></div>
    </div>
    <div className="ui-squircle relative mx-auto flex h-170 w-full max-w-96 flex-col overflow-hidden rounded-overlay border border-solid border-line bg-canvas">
      {children(scene, setScene)}
    </div>
  </main>;
}
