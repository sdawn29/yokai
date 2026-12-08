import { Link } from '@tanstack/react-router';
import { TerminalIcon } from '@yokai/ui';
import { WorkspaceFrame } from '../../app/workspace-frame';
import { paths } from '../../config/constants';
import { useWorkbench } from '../workbench';
import { ToolRunner } from './components/tool-runner';

export function ToolsPage({ toolId }: { toolId?: string }) {
  const { data, isPending, error } = useWorkbench();
  const tools = data?.tools ?? [];
  const selected = toolId ? tools.find(({ id }) => id === toolId) : tools[0];

  return <WorkspaceFrame section="Tools" title="Tools" sidebar={<>
    <h2 className="section-heading">Registered tools</h2>
    <nav aria-label="Registered tools" className="grid gap-1">
      {tools.map(({ id, title }) => <Link key={id} to={paths.tool} params={{ toolId: id }}
        aria-current={selected?.id === id ? 'page' : undefined} className="section-link">
        <TerminalIcon size={15} className="shrink-0" aria-hidden="true" /><span className="truncate">{title}</span>
      </Link>)}
    </nav>
  </>}>
    <div className="page-content max-w-4xl">
      {isPending && <p role="status" className="text-sm text-muted">Loading tools…</p>}
      {error && <p role="alert" className="text-sm">{error.message}</p>}
      {selected && <ToolRunner key={selected.id} tool={selected} />}
      {!isPending && !error && !selected && <section className="empty-state">
        <TerminalIcon size={21} className="text-muted" aria-hidden="true" />
        <div>
          <h2 className="text-lg font-semibold">{tools.length ? 'Tool unavailable.' : 'No tools available.'}</h2>
          {!tools.length && <p className="mt-1 text-sm text-muted">Enable an extension that contributes a tool. Hello Yokai includes Echo.</p>}
        </div>
        {tools.length
          ? <Link to={paths.tools} className="action-link">Browse registered tools</Link>
          : <Link to={paths.extensions} className="action-link">Manage extensions</Link>}
      </section>}
    </div>
  </WorkspaceFrame>;
}
