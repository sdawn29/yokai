import { useEffect, useRef } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Link, useNavigate } from '@tanstack/react-router';
import { Button, XIcon } from '@yokai/ui';
import { useLayout } from '../../app/layout-state';
import { WorkspaceFrame } from '../../app/workspace-frame';
import { paths } from '../../config/constants';
import { workbenchClient } from '../../platform/client';
import { useRunCommand } from '../command-palette';
import { useSessionPreview } from '../sessions/preview-state';
import { useWorkbench } from '../workbench';
import { ContributionNav } from './contribution-nav';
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

  return <WorkspaceFrame section="Home" title={owner?.title ?? 'Extension view'} sidebar={<ContributionNav />}>
    {open.length > 0 && <nav aria-label="Open extension views" className="rule-b flex flex-wrap gap-1.5 bg-sidebar px-4 py-2">
      {open.map(({ id, title }) => <div key={id}
        className="flex min-w-0 items-center rounded-lg px-0.5 has-[[aria-current=page]]:bg-raised">
        <Link to={paths.view} params={{ viewId: id }} className="ui-control min-w-0 break-words rounded-md px-2 py-1 text-xs text-muted hover:text-ink aria-[current=page]:text-ink"
          aria-current={viewId === id ? 'page' : undefined}>{title}</Link>
        <Button aria-label={'Close ' + title} onClick={() => {
          closeView(id);
          if (id === viewId) void navigate({ to: paths.home, search: useSessionPreview.getState().lastHome });
        }} className="min-h-6 min-w-6 shrink-0 px-0 text-muted"><XIcon size={13} aria-hidden="true" /></Button>
      </div>)}
    </nav>}
    <section className="page-content space-y-3">
      {!isPending && !owner && <p className="text-sm text-muted">Extension view unavailable.</p>}
      {owner && view.isPending && <p role="status" className="text-sm text-muted">Loading view…</p>}
      {owner && view.error && <p role="alert" className="text-sm">{view.error.message}</p>}
      {owner && view.data?.blocks.map((block, index) => block.type === 'text'
        ? <p className="whitespace-pre-wrap break-words text-sm" key={index}>{block.text}</p>
        : <Button key={index} variant="secondary" disabled={command.isPending || workbenchClient.mode !== 'desktop'}
          onClick={() => run(block.commandId)}>{block.label}</Button>)}
      {command.isPending && <Button onClick={() => operation.current?.abort()}>Cancel</Button>}
      {command.data && <p role="status" className="text-sm">{command.data.message}</p>}
      {command.error && <p role="alert" className="text-sm">{command.error.message}</p>}
    </section>
  </WorkspaceFrame>;
}
