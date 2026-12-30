import { devServerTab } from '@yokai/workbench-contract';
import { Button, EmptyState, IconButton, MessageIcon, Notice, PlayIcon, ServerIcon, XIcon } from '@yokai/ui';
import { TerminalView } from '../../../terminal';
import type { DevServer } from './use-dev-server';

/** What the server prints. It takes keys, as some servers do, but the server is started and ended from here. */
export function DevServerOutput({ dev, sessionId, onOpenPage }: { dev: DevServer; sessionId: string; onOpenPage?(url: string): void }) {
  const { status, code } = dev.state;
  if (!dev.command && status === 'stopped') return <EmptyState icon={<ServerIcon size={16} />} title="No dev server"
    action={<Button variant="secondary" onClick={dev.edit}>Set up dev server</Button>} />;
  const failed = status === 'failed';
  return <div className="flex h-full min-w-0 flex-col">
    {dev.error && <Notice form="strip" actions={<IconButton label="Dismiss" onClick={dev.dismissError}><XIcon size={16} /></IconButton>}>{dev.error}</Notice>}
    <div className="min-h-0 flex-1"><TerminalView sessionId={sessionId} slot={devServerTab} label="Dev server output" onOpenPage={onOpenPage} /></div>
    {(failed || status === 'stopped') && <Notice form="strip" tone={failed ? 'danger' : 'info'}
      actions={<span className="flex flex-wrap gap-2">
        {failed && <Button variant="secondary" onClick={dev.addOutput}><MessageIcon size={16} />Add to message</Button>}
        {dev.command && <Button variant="secondary" onClick={() => dev.start()}><PlayIcon size={16} />{failed ? 'Start again' : 'Start'}</Button>}
      </span>}>
      {!failed ? 'The dev server is stopped.' : code === undefined ? 'The dev server could not be started.' : `The dev server ended with code ${code}.`}</Notice>}
  </div>;
}
