import { useEffect, useRef, useState } from 'react';
import { ActionMenu, ArrowUpIcon, Button, CornerDownLeftIcon, FileTypeIcon, IconButton, ListChecksIcon, PaperclipIcon, PlusIcon, QuestionIcon, Spinner, StopIcon, Tooltip, XIcon } from '../../src';
import { AccessPanel, Answer, Shelf, Where, WhoPanel, projects, useGrowth } from '../composer-one/composer';
import type { Access, Config, Fact, Place } from '../composer-one/composer';

export type Look = 'tray' | 'split' | 'calm' | 'chips';

/** The box is the message and Send. What it says sits above it, and what it is set to sits below. */
export function Composer({ config, look = 'chips', onSend, onStop, onAnswer }: { config: Config; look?: Look; onSend?(text: string): void; onStop?(): void; onAnswer?(yes: boolean): void }) {
  const [draft, setDraft] = useState(config.draft ?? '');
  const [mode, setMode] = useState(config.mode);
  const [access, setAccess] = useState<Access>(config.access ?? 'ask');
  const [place, setPlace] = useState<Place>(config.place ?? 'local');
  const [project, setProject] = useState<string | undefined>(config.project === '' ? undefined : config.project ?? 'storefront');
  const [files, setFiles] = useState(config.files ?? []);
  const [gone, setGone] = useState<string[]>([]);
  const input = useRef<HTMLTextAreaElement>(null);
  // Words that go on below the field fade out, so they do not look cut off.
  const [below, setBelow] = useState(false);
  const measure = () => { const field = input.current; setBelow(Boolean(field && field.scrollHeight - field.scrollTop - field.clientHeight > 4)); };
  useEffect(() => {
    if (!input.current) return;
    const observer = new ResizeObserver(measure);
    observer.observe(input.current);
    return () => observer.disconnect();
  }, [config.request, config.readOnly]);
  const box = useGrowth();
  const loose = !config.started && place === 'worktree' && project ? projects[project]!.filter(({ branch }) => !branch) : [];
  const facts = [...(config.facts ?? []), ...(loose.length ? [{ tone: 'caution' as const, text: `${loose.map(({ name }) => name).join(' and ')} ${loose.length > 1 ? 'have no Git, so they are' : 'has no Git, so it is'} edited in place.` }] : [])]
    .filter(({ text }) => !gone.includes(text));
  const running = config.running;
  const ready = Boolean(draft.trim() || files.length) && !config.blocked && !config.sending;
  const send = () => { if (!ready) return; onSend?.(draft.trim()); setDraft(''); setFiles([]); input.current?.focus(); };
  const act = (action: string, fact: Fact) => { if (action === 'Edit') { setDraft(fact.text); input.current?.focus(); } setGone([...gone, fact.text]); };
  const verb = running === 'steer' ? 'Steer' : 'Queue';
  const modeOff = mode === 'plan' ? 'Turn off Plan mode' : 'Turn off Q&A mode';

  const at = { config, place, project, onPlace: setPlace, onProject: (next?: string) => { setProject(next); setPlace('local'); } };
  const where = <Where {...at} />;
  // Where a thread runs is chosen above the box, and once it has started it is only a fact, so it joins the row below.
  const above = look === 'split' || (look !== 'tray' && !config.started);
  // What + adds goes into the message, so it sits with it.
  const inside = look === 'chips' || look === 'calm';
  const add = <ActionMenu label="Add" hint="Files and modes" side="top" align="start" trigger={<PlusIcon size={16} />} items={[
        { value: 'attach', label: 'Attach files', icon: <PaperclipIcon size={16} /> },
        { value: 'plan', label: 'Plan mode', icon: <ListChecksIcon size={16} />, checked: mode === 'plan', separated: true }, { value: 'ask', label: 'Q&A mode', icon: <QuestionIcon size={16} />, checked: mode === 'ask' }]}
        onAction={(value) => { if (value === 'attach') setFiles([...files, { name: `notes-${files.length + 1}.md`, size: '4 KB' }]); else setMode(mode === value ? undefined : value as 'plan'); }} />;
  // A request is a card in every look, so that it stands out from the message it replaces.
  const surface = config.request ? 'rounded-surface border border-solid border-caution-edge bg-sidebar'
    : look === 'tray' ? 'rounded-field bg-raised' : look !== 'split' ? 'rounded-surface bg-raised' : 'rounded-surface border border-solid border-line bg-sidebar';
  const tray = look === 'tray' && !config.request && !config.readOnly;

  return <section aria-label="Message composer" className="@container min-w-0">
    {!config.request && facts.length > 0 && <div className={look === 'chips' ? 'above mb-2 rounded-field' : ''}><Shelf facts={facts} alone onAction={act} /></div>}
    {above && !config.request && !config.readOnly && <div className={`flex min-w-0 ${look === 'chips' ? 'above-each gap-2 pb-2' : 'gap-1 px-2 pb-1'}`}>{look === 'chips' ? <>
      <Where {...at} part="project" />
      {project && <Where {...at} part="place" />}
      {/* A new worktree or another Mac picks its own branch, but several folders still say which of them are copied. */}
      {project && (place === 'local' || (place === 'worktree' && projects[project]!.length > 1)) && <Where key={`${project} ${place}`} {...at} part="branch" />}
    </> : where}</div>}
    <div className={tray ? 'rounded-surface bg-sidebar p-1' : ''}>
    {!config.readOnly && <div ref={box}
      onClick={(event) => { if (!(event.target as Element).closest('button, textarea')) input.current?.focus(); }}
      className={`ui-focus-proxy relative min-w-0 overflow-hidden motion-safe:transition-colors ${surface}`}>
      {config.request ? <Answer key={config.request.kind} request={config.request} kept={Boolean(draft.trim())} onAnswer={(yes) => onAnswer?.(yes)} /> : <>
        {files.length > 0 && <ul aria-label="Attachments" className="flex flex-wrap gap-2 px-4 pt-3">{files.map((file) => <li key={file.name} title={`${file.name} · ${file.size}`} className={file.picture ? 'relative' : 'flex h-8 max-w-64 min-w-0 items-center gap-2 rounded-control bg-raised ps-2 pe-0.5 text-xs'}>
          {file.picture ? <span role="img" aria-label={file.name} className="block h-14 w-20 rounded-control" style={{ background: file.picture }} /> : <><FileTypeIcon path={file.name} /><span className="truncate">{file.name}</span><span className="shrink-0 text-subtle">{file.size}</span></>}
          <span className={file.picture ? 'absolute end-1 top-1 rounded-control bg-panel' : ''}><IconButton label={`Remove ${file.name}`} onClick={() => { setFiles(files.filter((item) => item !== file)); input.current?.focus(); }}><XIcon size={12} /></IconButton></span>
        </li>)}</ul>}
        {/* One line is centred beside Send. As the message grows, Send stays at the bottom. */}
        <div className="flex min-w-0 items-end gap-1 p-2">
          {inside && add}
          <textarea ref={input} aria-label="Message" rows={1} value={draft} placeholder={config.placeholder ?? (running ? 'Add to this while it works' : mode === 'plan' ? 'Describe what to plan' : mode === 'ask' ? 'Ask about the code' : config.started ? 'Reply' : 'Describe a task')}
            data-below={below} onScroll={measure}
            className={`message ui-focus-delegate ${inside ? 'px-1' : 'px-2'} block max-h-48 min-w-0 flex-1 self-center overflow-y-auto border-0 bg-transparent py-0 font-sans text-chat text-ink placeholder:text-subtle`}
            onChange={(event) => { setDraft(event.currentTarget.value); measure(); }}
            onKeyDown={(event) => { if (event.key === 'Enter' && !event.shiftKey && !event.nativeEvent.isComposing) { event.preventDefault(); send(); } }} />
          {running && <IconButton label="Stop response" shortcut="Esc" danger onClick={onStop}><StopIcon size={16} /></IconButton>}
          {/* While a reply runs, the button says what sending does to it. */}
          {running && (ready || config.sending) ? <Button variant="primary" className="ui-feedback shrink-0 text-xs" disabled={config.sending} onClick={send}>{config.sending ? <><Spinner />{running === 'steer' ? 'Steering' : 'Queueing'}</> : <>{verb}<CornerDownLeftIcon size={12} className="opacity-60" /></>}</Button>
            : !running && <Tooltip text="Send" shortcut="↵"><Button aria-label="Send message" variant={ready ? 'primary' : 'secondary'} className="size-control shrink-0 p-0!" disabled={!ready} onClick={send}>{config.sending ? <Spinner /> : <ArrowUpIcon size={16} />}</Button></Tooltip>}
        </div>
      </>}
      {config.drop && <div className="pointer-events-none absolute inset-0 flex items-center justify-center gap-2 rounded-[inherit] bg-sidebar/95 font-medium"><PaperclipIcon size={16} />Drop to attach</div>}
    </div>}
    {!config.request && !config.readOnly && <div className={`flex min-w-0 items-center gap-1 pt-1 ${tray ? 'px-1' : 'px-2'}`}>
      {!inside && add}
      {!config.noAgent && <span className="flex shrink-0"><AccessPanel value={access} onChange={setAccess} /></span>}
      {mode && <Tooltip text={modeOff}><button type="button" aria-label={modeOff} className="quiet w-auto! shrink-0 bg-info-soft! text-info!" onClick={() => { setMode(undefined); input.current?.focus(); }}>
        {mode === 'plan' ? 'Plan' : 'Q&A'}<XIcon size={12} /></button></Tooltip>}
      {!above && where}
      <span className="flex-1" />
      {config.count && <span className="shrink-0 px-2 text-xs tabular-nums text-caution">{config.count}</span>}
      <span className="flex shrink-0"><WhoPanel started={config.started} none={config.noAgent} running={Boolean(running)} /></span>
    </div>}
    </div>
  </section>;
}
