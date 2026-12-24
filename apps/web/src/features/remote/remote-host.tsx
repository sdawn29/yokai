/** What a paired device shows for the Mac: its questions, and that it cannot be reached. */
import { useEffect, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Button, CopyButton, FileTextIcon, FolderIcon, Modal, Notice } from '@yokai/ui';
import type { Confirmation } from '@yokai/workbench-contract';
import { ConfirmationDialog } from '../../confirm/confirmation-dialog';
import { answerAsk, listFolder, useRemote } from '../../platform/remote-bridge';
import { usePhone } from '../../platform/client';
import { Spirit } from '../sessions';
import type { RemoteAsk } from '../../platform/remote-bridge';

export function RemoteHost() {
  const ask = useRemote((state) => state.asks[0]);
  const connected = useRemote((state) => state.connected);
  const reconnects = useRemote((state) => state.reconnects);
  const phone = usePhone();
  const cache = useQueryClient();
  // A phone's keyboard lies over the page, so the app is sized to what is left above it. iPhone Safari also pans the page to show
  // the field, after the keyboard is up, so the app is moved to the part that is on screen.
  useEffect(() => {
    const viewport = window.visualViewport;
    if (!viewport) return;
    const { style } = document.documentElement;
    const fit = () => {
      // Zoomed in by hand, it pans like any page.
      if (viewport.scale > 1.01) return;
      window.scrollTo(0, 0);
      style.setProperty('--viewport-height', `${viewport.height}px`);
      style.setProperty('--viewport-top', `${Math.max(0, viewport.pageTop)}px`);
      // The keyboard covers the home indicator, whose room is then not needed.
      document.documentElement.toggleAttribute('data-keyboard', window.innerHeight - viewport.height > 120);
    };
    fit();
    viewport.addEventListener('resize', fit);
    viewport.addEventListener('scroll', fit);
    return () => { viewport.removeEventListener('resize', fit); viewport.removeEventListener('scroll', fit); };
  }, []);
  // Whatever changed while the Mac was out of reach is read again.
  useEffect(() => { if (reconnects) void cache.invalidateQueries(); }, [reconnects, cache]);
  return <>
    {!connected && phone && <div role="alert" className="glass offline-island">
      <Spirit mood="asleep" size={40} />
      <div className="min-w-0"><p className="font-semibold">Can’t reach your Mac</p><p className="text-xs text-muted">Check that it’s awake and on this Wi-Fi. Trying again.</p></div>
    </div>}
    {!connected && !phone && <div className="fixed inset-x-0 top-0 z-50">
      <Notice form="strip" tone="caution" title="Can’t reach your Mac">Trying again.</Notice>
    </div>}
    {ask && <Question key={ask.id} ask={ask} />}
  </>;
}

function Question({ ask }: { ask: RemoteAsk }) {
  if (ask.method === 'confirm') return <ConfirmationDialog {...ask.args as Confirmation} answer={(agreed) => answerAsk(ask.id, agreed)} />;
  if (ask.method === 'copyText' || ask.method === 'openLink') return <Modal open title={ask.method === 'copyText' ? 'Copy from your Mac' : 'Open link'} onOpenChange={() => answerAsk(ask.id)}>
    <p className="ui-inset mt-3 max-h-40 overflow-auto px-3 py-2 font-mono text-xs wrap-anywhere">{ask.args}</p>
    <div className="mt-4 flex items-center justify-end gap-2">
      <Button variant="secondary" onClick={() => answerAsk(ask.id)}>Close</Button>
      {ask.method === 'copyText' ? <CopyButton label="Copy" onCopy={() => navigator.clipboard.writeText(ask.args)} />
        : <Button variant="primary" onClick={() => { window.open(ask.args, '_blank', 'noopener,noreferrer'); answerAsk(ask.id); }}>Open</Button>}
    </div>
  </Modal>;
  return <Picker ask={ask} files={ask.method === 'chooseFile'} />;
}

/** Folders are on the Mac, so they are walked here one level at a time. */
function Picker({ ask, files }: { ask: RemoteAsk; files: boolean }) {
  const { title, buttonLabel } = ask.args as { title: string; buttonLabel?: string };
  const [at, setAt] = useState<string>();
  const [file, setFile] = useState<string>();
  const here = useQuery({ queryKey: ['remote-folder', at, files], queryFn: () => listFolder(at, files), gcTime: 0 });
  const go = (path: string) => { setFile(undefined); setAt(path); };
  const chosen = files ? file : here.data?.path;
  return <Modal open title={title} onOpenChange={() => answerAsk(ask.id)}>
    {here.data && <p className="mt-2 font-mono text-xs text-subtle wrap-anywhere">{here.data.path}</p>}
    {here.error && <Notice form="line">{here.error.message}</Notice>}
    <ul aria-label="Folders on your Mac" className="my-3 grid max-h-[50dvh] content-start overflow-auto">
      {here.data && here.data.path !== here.data.parent && <li><Button className="min-h-11 w-full justify-start gap-2" onClick={() => go(here.data.parent)}><FolderIcon />Parent folder</Button></li>}
      {here.data?.entries.map((entry) => {
        const path = `${here.data.path.replace(/\/$/, '')}/${entry.name}`;
        return <li key={entry.name}><Button className={`min-h-11 w-full justify-start gap-2 ${file === path ? 'bg-selected' : ''}`}
          aria-pressed={entry.folder ? undefined : file === path} onClick={() => entry.folder ? go(path) : setFile(path)}>
          {entry.folder ? <FolderIcon className="shrink-0" /> : <FileTextIcon className="shrink-0" />}<span className="min-w-0 truncate">{entry.name}</span>
        </Button></li>;
      })}
    </ul>
    <div className="flex justify-end gap-2">
      <Button variant="secondary" onClick={() => answerAsk(ask.id)}>Cancel</Button>
      <Button variant="primary" disabled={!chosen} onClick={() => answerAsk(ask.id, files ? chosen : [chosen])}>{buttonLabel ?? 'Choose folder'}</Button>
    </div>
  </Modal>;
}
