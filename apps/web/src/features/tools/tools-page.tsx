import { Link, useNavigate } from '@tanstack/react-router';
import { CodeIcon, EmptyState, PageHeading, FlatTabs, Notice } from '@yokai/ui';
import { PageLoading, PageUnavailable } from '../../app/page-state';
import { WorkspaceFrame } from '../../app/workspace-frame';
import { paths } from '../../config/constants';
import { HomeSidebar } from '../sessions';
import { useWorkbench } from '../workbench';
import { ToolRunner } from './components/tool-runner';

export function ToolsPage({ toolId }: { toolId?: string }) {
  const { data, isPending, error } = useWorkbench();
  const navigate = useNavigate();
  const tools = data?.tools ?? [];
  const selected = toolId ? tools.find(({ id }) => id === toolId) : tools[0];

  return <WorkspaceFrame section="Tools" title={selected?.title ?? 'Runner'} parent="Tools" heading={false} sidebar={<HomeSidebar />}>
    <div className={`page-content${selected ? ' max-w-[63.5rem]' : ''}`}>
      {isPending && <PageLoading>Loading tools</PageLoading>}
      {error && <Notice title="Tools could not be loaded">{error.message}</Notice>}
      {selected && <ToolRunner key={selected.id} tool={selected} tabs={tools.length > 1 && <div className="overflow-x-auto" data-no-scrollbar>
        <FlatTabs label="Registered tools" value={selected.id} tabs={tools.map(({ id, title }) => ({ value: id, label: title }))}
          onChange={(id) => { void navigate({ to: paths.tool, params: { toolId: id } }); }} />
      </div>} />}
      {!isPending && !error && !selected && (tools.length
        ? <PageUnavailable title="Tool unavailable" description="Its extension is off or was removed."
          action={<Link to={paths.tools} className="action-link">Browse registered tools</Link>} />
        : <>
          <PageHeading title="Tools" description="Run tools that enabled extensions provide." />
          <EmptyState icon={<CodeIcon size={16} />} title="No tools available"
            description="Enable an extension that contributes a tool. Hello Yokai includes Echo."
            action={<Link to={paths.extensions} className="action-link">Manage extensions</Link>} />
        </>)}
    </div>
  </WorkspaceFrame>;
}
