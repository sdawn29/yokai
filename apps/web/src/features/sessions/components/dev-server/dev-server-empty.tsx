import { Button, EmptyState, GlobeIcon, MessageIcon, ServerIcon, Spinner } from '@yokai/ui';
import type { WorkspaceBrowserTab } from '@yokai/workbench-contract';
import type { DevServer } from './use-dev-server';

/** In place of a page, when the reason may be the project's own server. */
export function DevServerEmpty({ dev, slot }: { dev: DevServer; slot: WorkspaceBrowserTab }) {
  const { command, state: { status, url, code } } = dev;
  if (status === 'starting') return <EmptyState icon={<Spinner />} title="Starting the dev server" description="The page opens when it is ready." />;
  if (status === 'running') return <EmptyState icon={<GlobeIcon size={16} />} title="No page open" description="Enter an address above, or open the dev server’s page."
    action={<Button variant="secondary" onClick={url ? () => dev.openPage(slot) : dev.showOutput}>{url ? `Open ${URL.parse(url)?.host}` : 'Show output'}</Button>} />;
  if (!command) return <EmptyState icon={<ServerIcon size={16} />} title="Nothing is running here" description="Add the command that starts this project, or enter an address above."
    action={<Button variant="secondary" onClick={dev.edit}>Set up dev server</Button>} />;
  const failed = status === 'failed';
  return <EmptyState icon={<ServerIcon size={16} />} title={failed ? 'The dev server failed' : 'The dev server is stopped'}
    description={failed ? code === undefined ? 'It could not be started.' : `It ended with code ${code}.` : command}
    action={<span className="flex flex-wrap justify-center gap-2">
      {failed && <Button variant="secondary" onClick={dev.addOutput}><MessageIcon size={16} />Add to message</Button>}
      {failed && <Button variant="secondary" onClick={dev.showOutput}>Show output</Button>}
      <Button variant="secondary" onClick={() => dev.start(slot)}>{failed ? 'Start again' : 'Start dev server'}</Button>
    </span>} />;
}
