// Starting a thread in its own worktree: the composer chip, the thread that results and what deleting it keeps.
import { useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { ArrowUpIcon, BranchIcon, Button, FolderAddIcon, FolderIcon, FolderOpenIcon, IconButton, Loading, Modal, Notice, PlusIcon, Segments, Select } from '../../src';
import './style.css';

const scenes = { folder: 'Project folder', worktree: 'Worktree', creating: 'Creating', failed: 'Not a repository', thread: 'Thread', delete: 'Delete' } as const;
type Scene = keyof typeof scenes;

function Composer({ scene }: { scene: Scene }) {
  const [place, setPlace] = useState(scene === 'folder' ? 'folder' : 'worktree');
  const inThread = scene === 'thread' || scene === 'delete';
  const worktree = place === 'worktree';
  return <div className="mx-auto grid w-full max-w-3xl min-w-0 gap-2">
    <div className="ui-squircle rounded-surface border border-solid border-line bg-sidebar">
      <div className="flex items-end gap-2 p-2">
        <IconButton label="Add"><PlusIcon /></IconButton>
        <p className="min-h-8 flex-1 py-1.5 text-ui leading-5 text-subtle">{inThread ? 'Reply' : 'Describe a task'}</p>
        <Button variant="secondary" aria-label="Send message" disabled={scene === 'creating' || scene === 'failed'}><ArrowUpIcon /></Button>
      </div>
    </div>
    {scene === 'creating' && <div className="px-2"><Loading size="line">Creating worktree</Loading></div>}
    {scene === 'failed' && <Notice form="line" className="px-2">A worktree needs a Git repository. Choose Project folder.</Notice>}
    {scene === 'worktree' && worktree && <p className="px-2 text-xs text-muted">Starts from the last commit on main. 2 uncommitted files stay in the project folder.</p>}
    <div className="flex flex-wrap items-center gap-2 px-1">
      <Select label="Project" variant="outline" side="top" icon={<FolderIcon />} value="yokai" disabled={inThread} items={[{ value: 'yokai', label: 'yokai' }]} onValueChange={() => {}} />
      {inThread ? <span className="ui-chip" title="This thread works in its own worktree"><BranchIcon size={16} />yokai/3f9a1c2e</span>
        : <><Select label="Work in" variant="outline" side="top" value={place} onValueChange={setPlace} items={[
          { value: 'folder', label: 'Project folder', detail: 'Edit your files directly', icon: <FolderOpenIcon /> },
          { value: 'worktree', label: 'New worktree', detail: 'A separate copy on its own branch', icon: <FolderAddIcon /> },
        ]} />
        <span className="ui-chip"><BranchIcon size={16} />main</span></>}
      <span className="flex-1" />
      <span className="ui-chip text-ink">Claude Code · Opus</span>
    </div>
  </div>;
}

function Mock() {
  const [scene, setScene] = useState<Scene>('folder');
  const [theme, setTheme] = useState<'dark' | 'light'>('dark');
  useEffect(() => { document.documentElement.dataset.theme = theme; }, [theme]);
  const close = () => setScene('thread');
  return <main className="grid min-h-screen grid-cols-[minmax(0,1fr)] grid-rows-[auto_1fr] gap-4 p-4 text-ui">
    <div className="flex flex-wrap items-center gap-2"><h1 className="text-title font-semibold">Worktrees</h1>
      <div className="max-w-full overflow-x-auto [scrollbar-width:none]"><Segments label="Scene" value={scene} options={Object.entries(scenes).map(([value, label]) => ({ value: value as Scene, label }))} onChange={(next) => setScene(next as Scene)} /></div>
      <span className="flex-1" />
      <Segments label="Theme" value={theme} options={[{ value: 'dark', label: 'Dark' }, { value: 'light', label: 'Light' }]} onChange={(next) => setTheme(next as typeof theme)} /></div>
    <div className="flex min-w-0 flex-col justify-center gap-6">
      {scene !== 'thread' && scene !== 'delete' && <h2 className="ui-page-title text-center">Start a conversation</h2>}
      <Composer key={scene} scene={scene} />
    </div>
    <Modal open={scene === 'delete'} onOpenChange={close} title="Delete thread?">
      <div className="mt-3 grid gap-3">
        <p className="text-ui text-muted">The thread and its messages are permanently deleted.</p>
        <Notice tone="caution" title="Its worktree has 3 uncommitted files">The worktree and branch yokai/3f9a1c2e stay on disk.</Notice>
        <div className="flex justify-end gap-2"><Button variant="secondary" onClick={close}>Cancel</Button><Button variant="danger" onClick={close}>Delete thread</Button></div>
      </div>
    </Modal>
  </main>;
}

createRoot(document.getElementById('root')!).render(<Mock />);
