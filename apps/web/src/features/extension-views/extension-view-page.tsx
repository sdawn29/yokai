import { useEffect, useRef } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Link, useNavigate } from '@tanstack/react-router';
import { Button, XIcon, IconButton, Notice } from '@yokai/ui';
import { useLayout } from '../../app/layout-state';
import { PageLoading, PageUnavailable } from '../../app/page-state';
import { WorkspaceFrame } from '../../app/workspace-frame';
import { paths } from '../../config/constants';
import { workbenchClient } from '../../platform/client';
import { useRunCommand } from '../command-palette';
import { HomeSidebar } from '../sessions';
import { useSessionPreview } from '../sessions/preview-state';
import { useWorkbench } from '../workbench';
import { viewOptions } from './data/view-queries';

export function ExtensionViewPage({ viewId }: { viewId: string }) {
  const { data, isPending } = useWorkbench();
  const owner = data?.views.find(({ id }) => id === viewId);
  const navigate = useNavigate();
  const openViews = useLayout((state) => state.openViews);
  const openView = useLayout((state) => state.openView);
  const closeView = useLayout((state) => state.closeView);
  const view = useQuery(viewOptions(viewId, Boolean(owner)));
  const command = useRunCommand();
  const operation = useRef<AbortController | undefined>(undefined);
  const open = data?.views.filter(({ id }) => openViews.includes(id)) ?? [];

  useEffect(() => {
    if (owner) openView(viewId);
  }, [openView, owner, viewId]);

  useEffect(() => () => operation.current?.abort(), [viewId]);

  function run(id: string) {
    if (operation.current) return;
    const controller = new AbortController();
    operation.current = controller;
    command.mutate({ id, signal: controller.signal }, { onSettled: () => { operation.current = undefined; } });
  }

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
      {owner && view.isPending && <PageLoading>Loading view</PageLoading>}
      {owner && view.error && <Notice title="The view could not be loaded" actions={<Button variant="secondary" onClick={() => void view.refetch()}>Try again</Button>}>{view.error.message}</Notice>}
      {owner && view.data?.blocks.map((block, index) => block.type === 'text'
        ? <p className="whitespace-pre-wrap break-words text-ui" key={index}>{block.text}</p>
        : block.type === 'command' && <Button key={index} variant="secondary" disabled={command.isPending || workbenchClient.mode !== 'desktop'}
          onClick={() => run(block.commandId)}>{block.label}</Button>)}
      {owner && workbenchClient.mode !== 'desktop' && view.data?.blocks.some((block) => block.type === 'command') &&
        <p className="text-xs text-subtle">Open Yokai desktop to run this view's commands.</p>}
      {command.isPending && <Button variant="secondary" onClick={() => operation.current?.abort()}>Cancel</Button>}
      {command.data && <p role="status" className="text-ui">{command.data.message}</p>}
      {command.error && <Notice title="The command failed">{command.error.message}</Notice>}
    </section>
  </WorkspaceFrame>;
}
