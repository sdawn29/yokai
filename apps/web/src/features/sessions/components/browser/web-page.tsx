import { useEffect, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { agentProviderNames, isLocalAddress, pageSizes, sizeOf, webAddress } from '@yokai/workbench-contract';
import type { BrowserActions, BrowserPage, PageSizeName, PickedElement, WorkspaceBrowserTab } from '@yokai/workbench-contract';
import {
  ActionMenu, ArrowLeftIcon, ArrowRightIcon, Button, CircleXIcon, CodeIcon, ConfirmDialog, CopyIcon, EllipsisIcon, EmptyState, FitWidthIcon, GlobeIcon, IconButton, ImageIcon,
  Input, LaptopIcon, LockIcon, Notice, PhoneIcon, PickElementIcon, RetryIcon, RotateIcon, TabletIcon, TrashIcon, WindowIcon, XIcon,
} from '@yokai/ui';
import { pageClient } from '../../../../platform/client';
import { addAttachments, readAttachments } from '../../data/read-attachments';
import { attachErrors, attachPageError } from '../../data/attach-errors';
import { pageErrorsAttachment } from '../../data/error-attachments';
import { useSessionPreview } from '../../preview-state';
import { runAction } from '../../../shortcuts';
import { AgentLogo } from '../agent-logo';
import { PageErrors } from './page-errors';
import { setPage, shownAddress, takeAddressFocus, usePage } from './pages';
import { DevServerEmpty, DevServerMenu } from '../dev-server';
import type { DevServer } from '../dev-server';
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

const sizes: Record<PageSizeName, { label: string; icon: ReactNode }> = {
  phone: { label: 'Phone', icon: <PhoneIcon size={16} /> },
  tablet: { label: 'Tablet', icon: <TabletIcon size={16} /> },
  desktop: { label: 'Desktop', icon: <WindowIcon size={16} /> },
};

/** One web page of a thread. Electron main draws the page itself over the area under the address. */
export function WebPage({ sessionId, slot, dev }: { sessionId: string; slot: WorkspaceBrowserTab; dev?: DevServer }) {
  const page = usePage(sessionId, slot);
  const [typed, setTyped] = useState<string>();
  const [error, setError] = useState<string>();
  const [picking, setPicking] = useState(false);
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
    // Nobody is left to take what would be picked.
    return () => { void pageClient?.call('runPage', { sessionId, slot, command: 'stopPicking' }).catch(() => {}); };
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

  async function attach(picture: string, name: string, element?: Pick<PickedElement, 'selector' | 'note'>) {
    const bytes = Uint8Array.from(atob(picture.slice(picture.indexOf(',') + 1)), (character) => character.charCodeAt(0));
    const read = await readAttachments([new File([bytes], name, { type: 'image/jpeg' })]);
    addToMessage(element ? read.map((item) => 'kind' in item && item.kind === 'image' ? { ...item, element } : item) : read);
  }

  function addToMessage(read: Awaited<ReturnType<typeof readAttachments>>) {
    useSessionPreview.getState().setAttachments(sessionId, (current) => {
      const { items, problem } = addAttachments(current, read);
      if (problem) setError(`${problem.title}. ${problem.text}`);
      return items;
    });
  }

  async function addPicture() {
    const picture = await pageClient?.call('capturePage', { sessionId, slot });
    if (!picture) return setError('There is nothing to take a picture of yet.');
    await attach(picture, `${URL.parse(url)?.hostname ?? 'page'}.jpg`);
  }

  async function pick() {
    setError(undefined);
    setPicking(true);
    try {
      const element = await pageClient?.call('pickElement', { sessionId, slot });
      if (!element) return;
      const { name, selector, note, picture } = element;
      if (picture) await attach(picture, name, { selector, note });
      else addToMessage([{ kind: 'text', name, text: note }]);
      runAction('composer.focus');
    } finally {
      setPicking(false);
    }
  }

  const size = page?.size;
  function resize(value: string) {
    const next = value === 'fit' ? undefined
      : value === 'turn' ? size && { name: size.name, ...(!size.turned && { turned: true as const }) } : { name: value as PageSizeName };
    setError(undefined);
    pageClient?.call('sizePage', { sessionId, slot, size: next }).catch(said);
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

  // A page of this computer that did not open is most likely waiting for the server.
  const serverSpeaks = !url || (isLocalAddress(url) && dev?.state.status !== 'running' && Boolean(dev?.command));
  const Icon = !url ? GlobeIcon : isLocalAddress(url) ? LaptopIcon : url.startsWith('https:') ? LockIcon : GlobeIcon;
  return <section aria-label="Web page" data-web-page={slot} className="@container flex h-full min-w-0 flex-col"
    onKeyDown={(event) => { if (picking && event.key === 'Escape') { event.stopPropagation(); run('stopPicking'); } }}>
    {/* In a narrow pane the address has a line of its own, so that it can be read. */}
    <div className="rule-b flex min-h-10 shrink-0 flex-wrap items-center gap-1 px-2 py-1">
      {/* Their names show above: below, they would be over the page. */}
      <span className="flex shrink-0">
        <IconButton label="Back" disabled={!page?.canGoBack} onClick={() => run('back')}><ArrowLeftIcon size={16} /></IconButton>
        <IconButton label="Forward" disabled={!page?.canGoForward} onClick={() => run('forward')}><ArrowRightIcon size={16} /></IconButton>
        {page?.loading ? <IconButton label="Stop loading" onClick={() => run('stop')}><XIcon size={16} /></IconButton>
          : <IconButton label="Reload" disabled={!url} onClick={() => run('reload')}><RetryIcon size={16} /></IconButton>}
      </span>
      <form noValidate className="relative min-w-0 flex-1 @max-sm:order-last @max-sm:basis-full" onSubmit={(event) => { event.preventDefault(); go(); }}>
        <Icon size={16} aria-hidden="true" className="pointer-events-none absolute start-2 top-1/2 -translate-y-1/2 text-subtle" />
        <Input ref={address} aria-label="Address" placeholder="Enter an address" spellCheck={false} autoComplete="off" value={typed ?? shownAddress(url)} aria-invalid={Boolean(error && typed !== undefined) || undefined}
          onValueChange={(next) => { setTyped(String(next)); setError(undefined); }} onFocus={(event) => event.currentTarget.select()}
          onKeyDown={(event) => { if (event.key === 'Escape' && typed !== undefined) { event.preventDefault(); setTyped(undefined); setError(undefined); } }}
          className="ui-input h-7 min-h-7 w-full min-w-0 truncate rounded-control ps-8 pe-2 text-xs" />
      </form>
      <span className="flex shrink-0 gap-1 @max-sm:ms-auto">
      {open && page?.errors && <PageErrors sessionId={sessionId} slot={slot} url={url} count={page.errors} onProblem={said}
        onAdd={(error) => setError(attachPageError(sessionId, url, error))}
        onAddAll={(errors) => setError(attachErrors(sessionId, pageErrorsAttachment(url, errors)))} />}
      <IconButton label="Pick an element" side="bottom" aria-pressed={picking} disabled={!open || page?.agent?.working}
        onClick={() => { if (picking) run('stopPicking'); else void pick().catch(said); }}><PickElementIcon size={16} /></IconButton>
      {dev && <DevServerMenu dev={dev} slot={slot} />}
      <ActionMenu label="Page options" trigger={<EllipsisIcon size={16} />} items={[
        { value: 'size', label: 'Page size', icon: <FitWidthIcon size={16} />, disabled: !open,
          choices: { value: size?.name ?? 'fit', onChoose: resize, options: [{ value: 'fit', label: 'Fit to pane', icon: <FitWidthIcon size={16} />, tone: 'neutral' },
            ...(Object.keys(pageSizes) as PageSizeName[]).map((name) => ({ value: name, ...sizes[name], tone: 'neutral' as const }))] } },
        { value: 'turn', label: 'Rotate', icon: <RotateIcon size={16} />, disabled: !open || !size || size.name === 'desktop' },
        { value: 'picture', label: 'Add picture to message', icon: <ImageIcon size={16} />, separated: true, disabled: !open },
        { value: 'copyAddress', label: 'Copy address', icon: <CopyIcon size={16} />, disabled: !url },
        { value: 'openOutside', label: 'Open in default browser', icon: <GlobeIcon size={16} />, disabled: !url },
        { value: 'devTools', label: 'Developer tools', icon: <CodeIcon size={16} />, disabled: !open },
        { value: 'clear', label: 'Clear browsing data', icon: <TrashIcon size={16} />, separated: true, danger: true },
      ]} onAction={(value) => {
        if (value === 'picture') void addPicture().catch(said);
        else if (value === 'clear') setClearing('asked');
        else if (value === 'turn') resize(value);
        else run(value as Command);
      }} />
      </span>
    </div>
    {error && <Notice form="strip" actions={<IconButton label="Dismiss" onClick={() => setError(undefined)}><XIcon size={16} /></IconButton>}>{error}</Notice>}
    {dev?.error && <Notice form="strip" actions={<IconButton label="Dismiss" onClick={dev.dismissError}><XIcon size={16} /></IconButton>}>{dev.error}</Notice>}
    {page?.notice && <Notice form="strip" tone="caution" actions={<IconButton label="Dismiss" onClick={() => run('dismissNotice')}><XIcon size={16} /></IconButton>}>{page.notice}</Notice>}
    {page?.agent && <Control agent={page.agent} run={run} />}
    {picking && <div role="status" className="rule-b flex min-h-9 shrink-0 items-center gap-2 px-3 py-1 text-xs">
      <PickElementIcon size={16} className="shrink-0 text-info" />
      <span className="min-w-0 flex-1 text-muted">Click what you want to talk about</span>
      <Button variant="secondary" onClick={() => run('stopPicking')}>Cancel</Button>
    </div>}
    <div className="relative flex min-h-0 flex-1 flex-col">
      {page?.loading && <span role="progressbar" aria-label="Loading page" className="h-0.5 w-3/5 shrink-0 bg-info" />}
      {/* The page has a keyboard of its own, so reaching it hands the keys over. Letting go first keeps the way back open. */}
      {open ? <div className="min-h-0 flex-1 bg-inset"><div ref={area} role="group" aria-label="Page content" tabIndex={0}
        // Main draws the page at the size's own width and scales it to this box.
        className={`mx-auto overflow-hidden ${size ? 'max-h-full' : 'size-full'}`}
        style={size && { width: `min(100%, ${sizeOf(size).width}px)`, aspectRatio: `${sizeOf(size).width} / ${sizeOf(size).height}` }}
        onFocus={(event) => { event.currentTarget.blur(); run('focus'); }}>
        {still && <img src={still} alt="" className="block size-full object-cover object-top-left" />}
      </div></div>
        : dev && serverSpeaks ? <DevServerEmpty dev={dev} slot={slot} />
        : page?.failure ? <EmptyState icon={<CircleXIcon size={16} />} title="Page did not open" description={page.failure}
          action={<Button variant="secondary" onClick={() => run('reload')}><RetryIcon size={16} />Try again</Button>} />
          : <EmptyState icon={<GlobeIcon size={16} />} title="No page open" description="Enter an address above, or ask the agent to open one." />}
    </div>
    <ConfirmDialog title="Clear browsing data?" open={Boolean(clearing)} pending={clearing === 'running'} confirm="Clear browsing data"
      description="This signs you out of every website in Yokai, in all threads, and removes their cookies and saved data. Your other browsers are not affected."
      onCancel={() => setClearing(undefined)} onConfirm={() => void clearData()} />
  </section>;
}
