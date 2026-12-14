import { useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { FileTextIcon, ImageIcon, PaperclipIcon } from '@phosphor-icons/react';
import { ArrowUpIcon, Button, FolderIcon, SegmentedControl, SegmentedControlItem, XIcon } from '../../src';
import './style.css';

const limits = { count: 8, image: 5 * 1024 * 1024, text: 256 * 1024 };
const textTypes = /\.(txt|md|json|jsonl|ya?ml|toml|csv|log|diff|patch|[cm]?[jt]sx?|css|html|xml|py|rb|go|rs|java|kt|swift|c|h|cpp|sh|sql)$/i;

interface Attachment { id: number; name: string; size: number; image?: string }

const size = (bytes: number) => bytes < 1024 * 1024 ? `${Math.max(1, Math.round(bytes / 1024))} KB` : `${(bytes / 1024 / 1024).toFixed(1)} MB`;

const picture = `data:image/svg+xml;utf8,${encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="320" height="200"><rect width="320" height="200" fill="#181818"/><rect width="80" height="200" fill="#222"/><rect x="96" y="20" width="208" height="14" rx="4" fill="#555"/><rect x="96" y="46" width="160" height="10" rx="4" fill="#3a3a3a"/><rect x="96" y="150" width="208" height="34" rx="8" fill="#2a2a2a" stroke="#e06c6c"/></svg>')}`;
let ids = 0;
const sample = {
  image: (): Attachment => ({ id: ++ids, name: 'composer-overlap.png', size: 184_320, image: picture }),
  file: (): Attachment => ({ id: ++ids, name: 'usage-meter.tsx', size: 2_150 }),
};

const scenes = { compose: 'Attach', drag: 'Dragging', sent: 'Sent', later: 'After restart', limits: 'Problems' };
type Scene = keyof typeof scenes;

/** The files waiting in the composer, or the ones a message took with it. */
function Attachments({ items, onRemove }: { items: Attachment[]; onRemove?(id: number): void }) {
  return <ul aria-label="Attachments" className={`m-0 flex list-none flex-wrap gap-2 p-0 ${onRemove ? '' : 'justify-end'}`}>
    {items.map((item) => <li key={item.id} title={`${item.name} · ${size(item.size)}`} className="relative">
      {item.image
        ? <img src={item.image} alt={item.name} className="block h-14 w-20 rounded-control border border-solid border-line object-cover" />
        : <span className="flex h-14 max-w-48 items-center gap-2 rounded-control border border-solid border-line bg-canvas px-2.5">
          {/\.(png|jpe?g|gif|webp)$/i.test(item.name) ? <ImageIcon size={16} className="shrink-0 text-muted" /> : <FileTextIcon size={16} className="shrink-0 text-muted" />}
          <span className="grid min-w-0 text-left">
            <span className="truncate text-ui">{item.name}</span>
            <span className="text-caption text-subtle">{size(item.size)}</span>
          </span>
        </span>}
      {onRemove && <button type="button" aria-label={`Remove ${item.name}`} onClick={() => onRemove(item.id)}
        className="absolute -end-1.5 -top-1.5 flex size-5 items-center justify-center rounded-control border border-solid border-edge bg-raised p-0 text-ink hover:bg-selected">
        <XIcon size={11} />
      </button>}
    </li>)}
  </ul>;
}

function Sent({ items, text }: { items: Attachment[]; text: string }) {
  return <div className="ms-auto grid max-w-[80%] justify-items-end gap-1.5">
    {items.length > 0 && <Attachments items={items} />}
    {text && <div className="rounded-surface bg-raised px-3 py-2 text-sm wrap-anywhere">{text}</div>}
  </div>;
}

function Problem({ title, text }: { title: string; text: string }) {
  return <div role="alert" className="px-2 pb-1.5">
    <p className="m-0 text-xs text-danger">{title}</p>
    <p className="m-0 text-xs text-muted">{text}</p>
  </div>;
}

function Composer({ items, setItems, dragging, textOnly, onSend }: {
  items: Attachment[]; setItems(items: Attachment[]): void; dragging?: boolean; textOnly?: boolean; onSend(text: string): void;
}) {
  const [draft, setDraft] = useState('');
  const [over, setOver] = useState(false);
  const [problem, setProblem] = useState<{ title: string; text: string }>();
  const picker = useRef<HTMLInputElement>(null);

  const add = (files: FileList | File[]) => {
    const next = [...items];
    let refused: typeof problem;
    for (const file of Array.from(files)) {
      const image = /^image\/(png|jpeg|gif|webp)$/.test(file.type);
      const text = !image && (file.type.startsWith('text/') || textTypes.test(file.name));
      if (next.length >= limits.count) refused = { title: `${file.name} not attached`, text: `A message takes up to ${limits.count} attachments.` };
      else if (!image && !text) refused = { title: `${file.name} not attached`, text: 'Yokai attaches images and text files.' };
      else if (image && textOnly) refused = { title: `${file.name} not attached`, text: 'This agent does not take images.' };
      else if (file.size > (image ? limits.image : limits.text)) refused = { title: `${file.name} is too large`, text: image ? 'Images can be up to 5 MB.' : 'Text files can be up to 256 KB.' };
      else next.push({ id: ++ids, name: file.name, size: file.size, image: image ? URL.createObjectURL(file) : undefined });
    }
    setItems(next);
    setProblem(refused);
  };
  const ready = Boolean(draft.trim() || items.length);
  const send = () => { if (!ready) return; onSend(draft.trim()); setDraft(''); setItems([]); setProblem(undefined); };
  const dropping = dragging || over;

  return <div className="grid">
    {problem && <Problem {...problem} />}
    <div className="ui-input-shell ui-focus-proxy relative border border-solid border-line bg-sidebar"
      onDragOver={(event) => { event.preventDefault(); setOver(true); }}
      onDragLeave={(event) => { if (!event.currentTarget.contains(event.relatedTarget as Node)) setOver(false); }}
      onDrop={(event) => { event.preventDefault(); setOver(false); add(event.dataTransfer.files); }}>
      {items.length > 0 && <div className="border-b border-line p-2.5">
        <Attachments items={items} onRemove={(id) => { setItems(items.filter((item) => item.id !== id)); setProblem(undefined); }} />
      </div>}
      <div className="flex items-end gap-1 p-2">
        <Button variant="ghost" aria-label="Attach files" className="size-8 shrink-0 p-0 text-muted" onClick={() => picker.current?.click()}>
          <PaperclipIcon size={16} aria-hidden="true" />
        </Button>
        <input ref={picker} type="file" multiple hidden onChange={(event) => { add(event.currentTarget.files!); event.currentTarget.value = ''; }} />
        <textarea aria-label="Message" rows={1} value={draft} placeholder="Message Claude Code…"
          onChange={(event) => setDraft(event.currentTarget.value)}
          onPaste={(event) => { if (event.clipboardData.files.length) { event.preventDefault(); add(event.clipboardData.files); } }}
          onKeyDown={(event) => { if (event.key === 'Enter' && !event.shiftKey) { event.preventDefault(); send(); } }}
          className="ui-focus-delegate max-h-40 min-h-8 min-w-0 flex-1 resize-none border-0 bg-transparent px-2 py-1.5 text-ui leading-5 text-ink outline-none [field-sizing:content] placeholder:text-subtle" />
        <Button variant="action" aria-label="Send message" disabled={!ready} onClick={send}><ArrowUpIcon size={16} /></Button>
      </div>
      {dropping && <div className="pointer-events-none absolute inset-0 flex items-center justify-center gap-2 border border-dashed border-ink bg-sidebar/95 text-ui font-medium">
        <PaperclipIcon size={16} aria-hidden="true" /> Drop to attach
      </div>}
    </div>
  </div>;
}

function Mock() {
  const [scene, setScene] = useState<Scene>('compose');
  const [items, setItems] = useState<Attachment[]>(() => [sample.image(), sample.file()]);
  const [sent, setSent] = useState<{ items: Attachment[]; text: string }>();
  const pick = (next: Scene) => {
    setScene(next);
    setSent(undefined);
    setItems(next === 'compose' ? [sample.image(), sample.file()] : []);
  };
  const history = scene === 'sent' || scene === 'later';
  return <main className="mx-auto grid max-w-2xl gap-6 px-4 py-6">
    <header className="grid gap-2">
      <h1 className="m-0 text-xl font-semibold">Attachments</h1>
      <p className="m-0 text-ui text-muted">Paste, drop or choose your own files. Nothing leaves this page. Choosing a situation again restarts it.</p>
      <SegmentedControl aria-label="Situation" value={scene} onValueChange={(next) => pick(next as Scene)}>
        {Object.entries(scenes).map(([value, name]) => <SegmentedControlItem key={value} value={value} onClick={() => pick(value as Scene)}>{name}</SegmentedControlItem>)}
      </SegmentedControl>
    </header>
    <div className="grid gap-3 border border-solid border-line bg-canvas p-4">
      {history && <>
        <Sent text="The meter runs under the model chip. Fix the layout."
          items={scene === 'later' ? [{ ...sample.image(), image: undefined }, sample.file()] : [sample.image(), sample.file()]} />
        <p className="m-0 text-ui">I can see the overlap in the screenshot. The meter is squeezed to a square; I’ll give its text room.</p>
        {scene === 'later' && <p className="m-0 text-caption text-subtle">Yokai keeps names and sizes with the thread, not the files.</p>}
      </>}
      {sent && <Sent {...sent} />}
      {scene === 'limits' && <>
        <p className="m-0 text-caption text-subtle">The three ways a file can be refused. The rest of the message stays.</p>
        <Problem title="recording.mov not attached" text="Yokai attaches images and text files." />
        <Problem title="full-page.png is too large" text="Images can be up to 5 MB." />
        <Problem title="screenshot.png not attached" text="This agent does not take images." />
      </>}
      <Composer key={scene} items={items} setItems={setItems} dragging={scene === 'drag'} onSend={(text) => setSent({ items, text })} />
      <div className="flex flex-wrap items-center gap-1.5 px-1">
        <button type="button" className="ui-chip"><FolderIcon size={14} />yokai</button>
        <span className="flex-1" />
        <button type="button" className="ui-chip text-ink">Opus 5.5 · High</button>
      </div>
    </div>
    {(scene === 'compose') && <div className="flex flex-wrap items-center gap-2">
      <span className="text-caption text-subtle">No file handy?</span>
      <Button variant="secondary" onClick={() => setItems([...items, sample.image()].slice(0, limits.count))}>Add a sample screenshot</Button>
      <Button variant="secondary" onClick={() => setItems([...items, sample.file()].slice(0, limits.count))}>Add a sample file</Button>
    </div>}
  </main>;
}

createRoot(document.getElementById('root')!).render(<Mock />);
