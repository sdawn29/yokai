import { ActionMenu, CircleXIcon, GlobeIcon, MessageIcon, PencilIcon, PlayIcon, RetryIcon, ServerIcon, Spinner, StopIcon, TerminalIcon } from '@yokai/ui';
import type { ActionMenuItem } from '@yokai/ui';
import type { WorkspaceBrowserTab } from '@yokai/workbench-contract';
import type { DevServer } from './use-dev-server';

/** Gone in the narrowest pane, where the row has no room for it. The button's hint still says it. */
const word = '@max-3xs:hidden';

/** What the server is doing, and everything to do about it, in one button. */
export function DevServerMenu({ dev, slot }: { dev: DevServer; slot: WorkspaceBrowserTab }) {
  const { command, shared, state: { status, url } } = dev;
  const at = url ? URL.parse(url) : undefined;
  const up = status === 'running' || status === 'starting';
  const items: ActionMenuItem[] = !command && !up ? [{ value: 'edit', label: 'Set up dev server', icon: <PencilIcon size={16} /> }] : [
    ...(up ? [{ value: 'open', label: 'Open page', detail: at?.host ?? (status === 'starting' ? 'Waiting for its address' : 'It printed no address'), icon: <GlobeIcon size={16} />, disabled: !at }]
      : [{ value: 'start', label: status === 'failed' ? 'Start again' : 'Start', detail: command, icon: <PlayIcon size={16} /> }]),
    { value: 'output', label: 'Show output', icon: <TerminalIcon size={16} />, disabled: status === 'stopped' },
    ...(status !== 'stopped' ? [{ value: 'add', label: status === 'failed' ? 'Add error to message' : 'Add output to message', icon: <MessageIcon size={16} /> }] : []),
    ...(up ? [{ value: 'start', label: 'Restart', icon: <RetryIcon size={16} />, separated: true },
      { value: 'stop', label: 'Stop', icon: <StopIcon size={16} />, ...(shared > 0 && { detail: `Shared with ${shared} other ${shared === 1 ? 'thread' : 'threads'}` }) }]
      : [{ value: 'edit', label: 'Edit command', icon: <PencilIcon size={16} />, separated: true }]),
  ];
  return <ActionMenu label="Dev server" hint={`Dev server: ${!command && !up ? 'not set up' : status}`} items={items} onAction={(value) => {
    if (value === 'open') dev.openPage(slot);
    else if (value === 'start') dev.start(slot);
    else if (value === 'stop') dev.stop();
    else if (value === 'output') dev.showOutput();
    else if (value === 'add') dev.addOutput();
    else dev.edit();
  }} trigger={status === 'running' ? <span className="flex items-center gap-1"><ServerIcon size={16} className="text-positive" />{at?.port && <span className={`text-xs text-ink tabular-nums ${word}`}>{at.port}</span>}</span>
    : status === 'starting' ? <span className="flex items-center gap-1"><Spinner /><span className={`text-xs ${word}`}>Starting</span></span>
    : status === 'failed' ? <>
      <span className={`flex items-center gap-1 text-danger ${word}`}><CircleXIcon size={16} /><span className="text-xs">Failed</span></span>
      {/* Without its word, the cross could be the page's errors. */}
      <span className="relative hidden @max-3xs:block"><ServerIcon size={16} /><span aria-hidden="true" className="ui-round absolute -end-1 -top-1 size-1.5 rounded-full bg-danger" /></span>
    </>
    : <ServerIcon size={16} />} />;
}
