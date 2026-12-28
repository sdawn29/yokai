import { useEffect, useRef, useState } from 'react';
import { agentProviderNames, isLocalAddress, webAddress } from '@yokai/workbench-contract';
import type { BrowserActions, BrowserPage, WorkspaceBrowserTab } from '@yokai/workbench-contract';
import {
  ActionMenu, ArrowLeftIcon, ArrowRightIcon, Button, CircleXIcon, CodeIcon, ConfirmDialog, CopyIcon, EllipsisIcon, EmptyState, GlobeIcon, IconButton, ImageIcon,
  Input, LaptopIcon, LockIcon, Notice, RetryIcon, TrashIcon, XIcon,
} from '@yokai/ui';
import { pageClient } from '../../../../platform/client';
import { addAttachments, readAttachments } from '../../data/read-attachments';
import { useSessionPreview } from '../../preview-state';
import { AgentLogo } from '../agent-logo';
import { setPage, shownAddress, takeAddressFocus, usePage } from './pages';
import { usePlacement } from './use-placement';

type Command = BrowserActions['runPage']['args']['command'];

/** Who has the page. Taking over stops the agent there until it is handed back. */
function Control({ agent, run }: { agent: NonNullable<BrowserPage['agent']>; run(command: Command): void }) {
  const name = agentProviderNames[agent.provider];
  return <div role="status" className="rule-b flex min-h-9 shrink-0 items-center gap-2 px-3 py-1 text-xs">
    <span className="shrink-0"><AgentLogo provider={agent.provider} size={16} /></span>
    <span className="min-w-0 flex-1 text-muted wrap-anywhere">{agent.paused ? `${name} is paused`
      : <span className={agent.working ? 'activity-shimmer' : ''}>{agent.step || `${name} is using this page`}</span>}</span>
    <Button variant={agent.paused ? 'primary' : 'secondary'} onClick={() => run(agent.paused ? 'handBack' : 'takeOver')}>{agent.paused ? 'Hand back' : 'Take over'}</Button>
  </div>;
}

/** One web page of a thread. Electron main draws the page itself over the area under the address. */
export function WebPage({ sessionId, slot }: { sessionId: string; slot: WorkspaceBrowserTab }) {
  const page = usePage(sessionId, slot);
  const [typed, setTyped] = useState<string>();
  const [error, setError] = useState<string>();
  const [clearing, setClearing] = useState<'asked' | 'running'>();
  const address = useRef<HTMLInputElement>(null);
  const area = useRef<HTMLDivElement>(null);
  const url = page?.url ?? '';
  const open = Boolean(url) && !page?.failure;
  const still = usePlacement(sessionId, slot, area, open);
  const said = (problem: unknown) => setError(problem instanceof Error ? problem.message : 'The browser could not do that.');

  useEffect(() => {
    if (takeAddressFocus(slot)) address.current?.focus();
    pageClient?.call('openPage', { sessionId, slot }).then((state) => setPage(sessionId, slot, state), said);
  }, [sessionId, slot]);

  const run = (command: Command) => {
    setError(undefined);
    pageClient?.call('runPage', { sessionId, slot, command }).catch(said);
  };

  function go() {
    const next = webAddress(typed ?? url);
    if (!next) return setError('Enter a web address, such as example.com.');
    setError(undefined);
    setTyped(undefined);
    address.current?.blur();
    pageClient?.call('goToPage', { sessionId, slot, address: next }).then(() => run('focus'), said);
  }

  async function addPicture() {
    const picture = await pageClient?.call('capturePage', { sessionId, slot });
    if (!picture) return setError('There is nothing to take a picture of yet.');
    const bytes = Uint8Array.from(atob(picture.slice(picture.indexOf(',') + 1)), (character) => character.charCodeAt(0));
    const read = await readAttachments([new File([bytes], `${URL.parse(url)?.hostname ?? 'page'}.jpg`, { type: 'image/jpeg' })]);
    useSessionPreview.getState().setAttachments(sessionId, (current) => {
      const { items, problem } = addAttachments(current, read);
      if (problem) setError(`${problem.title}. ${problem.text}`);
      return items;
    });
  }

  async function clearData() {
    setClearing('running');
    try {
      await pageClient?.call('clearBrowsingData', undefined);
    } catch (problem) {
      said(problem);
    } finally {
      setClearing(undefined);
    }
  }

  const Icon = !url ? GlobeIcon : isLocalAddress(url) ? LaptopIcon : url.startsWith('https:') ? LockIcon : GlobeIcon;
  return <section aria-label="Web page" data-web-page={slot} className="flex h-full min-w-0 flex-col">
    <div className="rule-b flex h-10 shrink-0 items-center gap-1 px-2">
      {/* Their names show above: below, they would be over the page. */}
      <span className="flex shrink-0">
        <IconButton label="Back" disabled={!page?.canGoBack} onClick={() => run('back')}><ArrowLeftIcon size={16} /></IconButton>
        <IconButton label="Forward" disabled={!page?.canGoForward} onClick={() => run('forward')}><ArrowRightIcon size={16} /></IconButton>
        {page?.loading ? <IconButton label="Stop loading" onClick={() => run('stop')}><XIcon size={16} /></IconButton>
          : <IconButton label="Reload" disabled={!url} onClick={() => run('reload')}><RetryIcon size={16} /></IconButton>}
      </span>
      <form noValidate className="relative min-w-0 flex-1" onSubmit={(event) => { event.preventDefault(); go(); }}>
        <Icon size={16} aria-hidden="true" className="pointer-events-none absolute start-2 top-1/2 -translate-y-1/2 text-subtle" />
        <Input ref={address} aria-label="Address" placeholder="Enter an address" spellCheck={false} autoComplete="off" value={typed ?? shownAddress(url)} aria-invalid={Boolean(error && typed !== undefined) || undefined}
          onValueChange={(next) => { setTyped(String(next)); setError(undefined); }} onFocus={(event) => event.currentTarget.select()}
          onKeyDown={(event) => { if (event.key === 'Escape' && typed !== undefined) { event.preventDefault(); setTyped(undefined); setError(undefined); } }}
          className="ui-input h-7 min-h-7 w-full min-w-0 truncate rounded-control ps-8 pe-2 text-xs" />
      </form>
      <ActionMenu label="Page options" trigger={<EllipsisIcon size={16} />} items={[
        { value: 'picture', label: 'Add picture to message', icon: <ImageIcon size={16} />, disabled: !open },
        { value: 'copyAddress', label: 'Copy address', icon: <CopyIcon size={16} />, disabled: !url },
        { value: 'openOutside', label: 'Open in default browser', icon: <GlobeIcon size={16} />, disabled: !url },
        { value: 'devTools', label: 'Developer tools', icon: <CodeIcon size={16} />, disabled: !open },
        { value: 'clear', label: 'Clear browsing data', icon: <TrashIcon size={16} />, separated: true, danger: true },
      ]} onAction={(value) => {
        if (value === 'picture') void addPicture().catch(said);
        else if (value === 'clear') setClearing('asked');
        else run(value as Command);
      }} />
    </div>
    {error && <Notice form="strip" actions={<IconButton label="Dismiss" onClick={() => setError(undefined)}><XIcon size={16} /></IconButton>}>{error}</Notice>}
    {page?.notice && <Notice form="strip" tone="caution" actions={<IconButton label="Dismiss" onClick={() => run('dismissNotice')}><XIcon size={16} /></IconButton>}>{page.notice}</Notice>}
    {page?.agent && <Control agent={page.agent} run={run} />}
    <div className="relative flex min-h-0 flex-1 flex-col">
      {page?.loading && <span role="progressbar" aria-label="Loading page" className="h-0.5 w-3/5 shrink-0 bg-info" />}
      {/* The page has a keyboard of its own, so reaching it hands the keys over. Letting go first keeps the way back open. */}
      {open ? <div ref={area} role="group" aria-label="Page content" tabIndex={0} className="min-h-0 flex-1 overflow-hidden"
        onFocus={(event) => { event.currentTarget.blur(); run('focus'); }}>
        {still && <img src={still} alt="" className="block size-full object-cover object-top-left" />}
      </div>
        : page?.failure ? <EmptyState icon={<CircleXIcon size={16} />} title="Page did not open" description={page.failure}
          action={<Button variant="secondary" onClick={() => run('reload')}><RetryIcon size={16} />Try again</Button>} />
          : <EmptyState icon={<GlobeIcon size={16} />} title="No page open" description="Enter an address above, or ask the agent to open one." />}
    </div>
    <ConfirmDialog title="Clear browsing data?" open={Boolean(clearing)} pending={clearing === 'running'} confirm="Clear browsing data"
      description="This signs you out of every website in Yokai, in all threads, and removes their cookies and saved data. Your other browsers are not affected."
      onCancel={() => setClearing(undefined)} onConfirm={() => void clearData()} />
  </section>;
}
