import { createRoot } from 'react-dom/client';
import { Button, FileTypeIcon } from '../../src';
import './style.css';

type File = { name: string; added: number; removed: number };

const files: File[] = [
  { name: 'sample.test.ts', added: 3, removed: 1 },
  { name: 'temp-dir.ts', added: 5, removed: 0 },
  { name: 'shared-database.ts', added: 0, removed: 2 },
];

function Counts({ added, removed }: { added: number; removed: number }) {
  return <span className="shrink-0 tabular-nums"><span className="text-positive">+{added}</span> <span className="text-danger">−{removed}</span></span>;
}

function Card({ list }: { list: File[] }) {
  return <section aria-label="Changed files" className="min-w-0 overflow-hidden rounded-field border border-solid border-line text-xs">
    <div className="rule-b flex min-h-9 items-center gap-2 px-3 py-1">
      <span className="font-semibold">{list.length === 1 ? '1 file changed' : `${list.length} files changed`}</span>
      <Counts added={list.reduce((sum, file) => sum + file.added, 0)} removed={list.reduce((sum, file) => sum + file.removed, 0)} />
      <Button variant="secondary" className="ms-auto h-6 min-h-6 shrink-0 px-2 text-xs">View changes</Button>
    </div>
    <ul className="m-0 list-none p-1">{list.map((file) => <li key={file.name} className="flex h-7.5 min-w-0 items-center gap-2 px-2">
      <FileTypeIcon path={file.name} />
      <code className="min-w-0 truncate font-mono" title={file.name}>{file.name}</code>
      <span className="ms-auto"><Counts added={file.added} removed={file.removed} /></span>
    </li>)}</ul>
  </section>;
}

function Mock() {
  return <main className="mx-auto grid max-w-2xl grid-cols-[minmax(0,1fr)] gap-8 px-4 py-6">
    {[files, files.slice(0, 1)].map((list) => <div key={list.length} className="grid min-w-0 gap-3">
      <p className="m-0 text-ui">The test shared one database file between runs. Each test now gets its own directory, and both pass.</p>
      <Card list={list} />
    </div>)}
  </main>;
}

createRoot(document.getElementById('root')!).render(<Mock />);
