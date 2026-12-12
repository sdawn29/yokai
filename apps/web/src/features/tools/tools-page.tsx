import { Link } from '@tanstack/react-router';
import { EmptyState, TerminalIcon } from '@yokai/ui';
import { WorkspaceFrame } from '../../app/workspace-frame';
import { SidebarGroupHeading } from '../../app/sidebar';
import { paths } from '../../config/constants';
import { SearchLauncher } from '../command-palette';
import { useWorkbench } from '../workbench';
import { ToolRunner } from './components/tool-runner';

export function ToolsPage({ toolId }: { toolId?: string }) {
  const { data, isPending, error } = useWorkbench();
  const tools = data?.tools ?? [];
  const selected = toolId ? tools.find(({ id }) => id === toolId) : tools[0];

  return <WorkspaceFrame section="Tools" title={selected?.title ?? 'Tools'} parent={selected ? 'Tools' : undefined} heading={!selected} sidebar={<>
    <SearchLauncher />
    <SidebarGroupHeading>Registered tools</SidebarGroupHeading>
    <nav aria-label="Registered tools" className="grid gap-0.5">
      {tools.map(({ id, title }) => <Link key={id} to={paths.tool} params={{ toolId: id }}
        aria-current={selected?.id === id ? 'page' : undefined} className="section-link section-item">
        <TerminalIcon size={16} className="shrink-0" aria-hidden="true" /><span className="truncate">{title}</span>
      </Link>)}
    </nav>
    {!isPending && tools.length === 0 && <p className="px-2 py-1 text-xs text-subtle">No tools yet.</p>}
  </>}>
    <div className="page-content max-w-[63.5rem]">
      {isPending && <p role="status" className="text-ui text-muted">Loading tools…</p>}
      {error && <p role="alert" className="text-ui">{error.message}</p>}
      {selected && <ToolRunner key={selected.id} tool={selected} />}
      {!isPending && !error && !selected && <EmptyState icon={<TerminalIcon size={17} />}
        title={tools.length ? 'Tool unavailable.' : 'No tools available.'}
        description={tools.length ? undefined : 'Enable an extension that contributes a tool. Hello Yokai includes Echo.'}
        action={tools.length
          ? <Link to={paths.tools} className="action-link">Browse registered tools</Link>
          : <Link to={paths.extensions} className="action-link">Manage extensions</Link>} />}
    </div>
  </WorkspaceFrame>;
}
