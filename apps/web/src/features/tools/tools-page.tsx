import { Link } from '@tanstack/react-router';
import { CodeIcon, EmptyState, PageHeading } from '@yokai/ui';
import { WorkspaceFrame } from '../../app/workspace-frame';
import { paths } from '../../config/constants';
import { HomeSidebar } from '../sessions';
import { useWorkbench } from '../workbench';
import { ToolRunner } from './components/tool-runner';

export function ToolsPage({ toolId }: { toolId?: string }) {
  const { data, isPending, error } = useWorkbench();
  const tools = data?.tools ?? [];
  const selected = toolId ? tools.find(({ id }) => id === toolId) : tools[0];

  return <WorkspaceFrame section="Tools" title={selected?.title ?? 'Runner'} parent="Tools" heading={false} sidebar={<HomeSidebar />}>
    <div className="page-content page-centered max-w-[63.5rem]">
      {!selected && <PageHeading title="Tools" description="Run tools that enabled extensions provide." />}
      {isPending && <p role="status" className="text-ui text-muted">Loading tools</p>}
      {error && <p role="alert" className="text-ui">{error.message}</p>}
      {tools.length > 0 && <nav aria-label="Registered tools" className="flex flex-wrap gap-1">
        {tools.map(({ id, title }) => <Link key={id} to={paths.tool} params={{ toolId: id }}
          aria-current={selected?.id === id ? 'page' : undefined} className="section-link section-item">
          <CodeIcon size={16} className="shrink-0" aria-hidden="true" /><span className="truncate">{title}</span>
        </Link>)}
      </nav>}
      {selected && <ToolRunner key={selected.id} tool={selected} />}
      {!isPending && !error && !selected && <EmptyState icon={<CodeIcon size={17} />}
        title={tools.length ? 'Tool unavailable.' : 'No tools available.'}
        description={tools.length ? undefined : 'Enable an extension that contributes a tool. Hello Yokai includes Echo.'}
        action={tools.length
          ? <Link to={paths.tools} className="action-link">Browse registered tools</Link>
          : <Link to={paths.extensions} className="action-link">Manage extensions</Link>} />}
    </div>
  </WorkspaceFrame>;
}
