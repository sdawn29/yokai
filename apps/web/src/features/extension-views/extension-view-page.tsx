import { useEffect } from 'react';
import { Link, useNavigate } from '@tanstack/react-router';
import { XIcon, IconButton } from '@yokai/ui';
import { agentSessionId } from '@yokai/workbench-contract';
import type { WorkspaceScope } from '@yokai/workbench-contract';
import { useLayout } from '../../app/layout-state';
import { PageLoading, PageUnavailable } from '../../app/page-state';
import { WorkspaceFrame } from '../../app/workspace-frame';
import { paths } from '../../config/constants';
import { HomeSidebar } from '../sessions';
import { useSessionPreview } from '../sessions/preview-state';
import { useWorkbench } from '../workbench';
import { ViewScreen } from './components/view-screen';

export function ExtensionViewPage({ viewId }: { viewId: string }) {
  const { data, isPending } = useWorkbench();
  const owner = data?.views.find(({ id }) => id === viewId);
  const navigate = useNavigate();
  const openViews = useLayout((state) => state.openViews);
  const openView = useLayout((state) => state.openView);
  const closeView = useLayout((state) => state.closeView);
  const { session, project } = useSessionPreview((state) => state.lastHome);
  // The view is told the folder of what Home last showed.
  const scope: WorkspaceScope | undefined = project ? { kind: 'project', projectId: project }
    : agentSessionId.safeParse(session).success ? { kind: 'thread', sessionId: session! } : undefined;
  const open = data?.views.filter(({ id }) => openViews.includes(id)) ?? [];

  useEffect(() => {
    if (owner) openView(viewId);
  }, [openView, owner, viewId]);

  return <WorkspaceFrame section="Home" title={owner?.title ?? 'Extension view'} sidebar={<HomeSidebar />}>
    {open.length > 0 && <nav aria-label="Open extension views" className="rule-b flex flex-wrap gap-1 bg-sidebar px-2 py-1">
      {open.map(({ id, title }) => <div key={id}
        className="flex min-w-0 items-center rounded-control px-0.5 has-[[aria-current=page]]:bg-raised">
        <Link to={paths.view} params={{ viewId: id }} className="ui-control min-w-0 break-words rounded-control px-2 py-1 text-xs text-muted no-underline hover:text-ink aria-[current=page]:text-ink"
          aria-current={viewId === id ? 'page' : undefined}>{title}</Link>
        <IconButton label={'Close ' + title} onClick={() => {
          closeView(id);
          if (id === viewId) void navigate({ to: paths.home, search: useSessionPreview.getState().lastHome });
        }}><XIcon size={16} aria-hidden="true" /></IconButton>
      </div>)}
    </nav>}
    <section className="page-content [&>button]:w-fit">
      {isPending && <PageLoading>Loading view</PageLoading>}
      {!isPending && !owner && <PageUnavailable title="Extension view unavailable" description="The extension that adds it is off or was removed."
        action={<Link to={paths.extensions} className="action-link">Manage extensions</Link>} />}
      {owner && <ViewScreen key={viewId} viewId={viewId} scope={scope}
        onOpen={(id) => void navigate({ to: paths.view, params: { viewId: id } })} />}
    </section>
  </WorkspaceFrame>;
}
