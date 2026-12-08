import { Link } from '@tanstack/react-router';
import { BlocksIcon, Button, ChevronRightIcon, FolderIcon } from '@yokai/ui';
import type { ExtensionSummary, Workbench } from '@yokai/workbench-contract';
import { WorkspaceFrame } from '../../app/workspace-frame';
import { paths, sampleExtension } from '../../config/constants';
import { workbenchClient } from '../../platform/client';
import { useWorkbench } from '../workbench';
import { useExtensionActions } from './data/extension-mutations';

const statusLabels = {
  ready: 'Enabled',
  activating: 'Activating',
  active: 'Active',
  stopping: 'Stopping',
  disabled: 'Disabled',
  failed: 'Failed',
} satisfies Record<ExtensionSummary['status'], string>;

function ExtensionNavigation({ extensions, selected }: { extensions: ExtensionSummary[]; selected?: string }) {
  return <>
    <h2 className="section-heading">Extensions</h2>
    <nav className="grid gap-1" aria-label="Extension pages">
      <Link to={paths.extensions} aria-current={!selected ? 'page' : undefined} className="section-link">Installed</Link>
      {extensions.map((extension) => <Link key={extension.id} to={paths.extension} params={{ extensionId: extension.id }}
        aria-current={selected === extension.id ? 'page' : undefined} className="section-link">
        <BlocksIcon size={15} className="shrink-0" aria-hidden="true" /><span className="truncate">{extension.name}</span>
      </Link>)}
    </nav>
  </>;
}

const ownsContribution = (extensionId: string, contributionId: string) => contributionId.startsWith(extensionId + '.');

function ExtensionContributions({ extensionId, data }: { extensionId: string; data: Workbench }) {
  const commands = data.commands.filter(({ id }) => ownsContribution(extensionId, id));
  const views = data.views.filter(({ id }) => ownsContribution(extensionId, id));
  const tools = data.tools.filter(({ id }) => ownsContribution(extensionId, id));
  return <section className="mt-6">
    <h3 className="mb-2 text-sm font-semibold">Contributions</h3>
    {commands.length + views.length + tools.length === 0
      ? <p className="text-sm text-muted">No contributions are currently available.</p>
      : <ul role="list" className="ui-surface divide-y divide-line text-sm">
          {commands.map(({ id, title }) => <li key={id} className="flex items-center justify-between gap-3 px-3 py-2.5">
            <span className="min-w-0 break-words">{title}</span><span className="text-xs text-muted">Command</span>
          </li>)}
          {views.map(({ id, title }) => <li key={id}>
            <Link to={paths.view} params={{ viewId: id }} className="ui-control flex items-center justify-between gap-3 rounded-lg px-3 py-2.5 hover:bg-raised">
              <span className="min-w-0 break-words">{title}</span><span className="flex items-center gap-2 text-xs text-muted">View<ChevronRightIcon size={13} /></span>
            </Link>
          </li>)}
          {tools.map(({ id, title }) => <li key={id}>
            <Link to={paths.tool} params={{ toolId: id }} className="ui-control flex items-center justify-between gap-3 rounded-lg px-3 py-2.5 hover:bg-raised">
              <span className="min-w-0 break-words">{title}</span><span className="flex items-center gap-2 text-xs text-muted">Tool<ChevronRightIcon size={13} /></span>
            </Link>
          </li>)}
        </ul>}
  </section>;
}

export function ExtensionsPage({ extensionId }: { extensionId?: string }) {
  const { data, isPending, error } = useWorkbench();
  const actions = useExtensionActions();
  const extension = data?.extensions.find(({ id }) => id === extensionId);
  const desktop = workbenchClient.mode === 'desktop';
  const hasOtherExtensions = Boolean(data?.extensions.length) && !data?.extensions.some(({ id }) => id === sampleExtension.id);
  const enabled = extension && (extension.status === 'ready' || extension.status === 'active' || extension.status === 'activating');

  return <WorkspaceFrame section="Extensions" title="Extensions"
    sidebar={<ExtensionNavigation extensions={data?.extensions ?? []} selected={extensionId} />}>
    <div className="page-content">
      {isPending && <p role="status" className="text-sm text-muted">Loading extensions…</p>}
      {(error || actions.error) && <p role="alert" className="mb-3 text-sm">{(error ?? actions.error)?.message}</p>}
      {extensionId ? (extension && data ? <>
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div><h2 className="text-2xl font-semibold tracking-tight">{extension.name}</h2>
            <p className="mt-1 text-xs text-muted"><code>{extension.id}</code> · {extension.version}</p>
          </div>
          <Button variant="secondary" disabled={!desktop || actions.isPending || extension.status === 'stopping'}
            onClick={() => actions.mutate({ kind: 'enable', id: extension.id, enabled: !enabled })}>
            {enabled ? 'Disable' : 'Enable'}
          </Button>
        </div>
        <dl className="ui-surface mt-6 grid grid-cols-2 gap-4 px-4 py-3 text-sm">
          <div><dt className="text-xs text-muted">Status</dt><dd className="mt-1 font-medium">{statusLabels[extension.status]}</dd></div>
          <div><dt className="text-xs text-muted">Source</dt><dd className="mt-1 font-medium">{desktop ? 'Local folder' : 'Sample data'}</dd></div>
        </dl>
        {extension.error && <p role="alert" className="mt-3 text-sm">{extension.error.code} · {extension.error.message}</p>}
        <ExtensionContributions extensionId={extension.id} data={data} />
        {extension.logs.length > 0 && <details className="mt-5 text-sm">
          <summary className="cursor-pointer font-medium">Extension logs</summary>
          <pre className="ui-inset mt-3 whitespace-pre-wrap break-words p-3 text-xs leading-relaxed text-muted">{extension.logs.join('\n')}</pre>
        </details>}
      </> : !isPending && !error && <div className="empty-state">
        <h2 className="text-lg font-semibold">Extension unavailable</h2>
        <Link to={paths.extensions} className="action-link">Back to installed extensions</Link>
      </div>) : <>
        <header className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 className="text-2xl font-semibold tracking-tight">Installed extensions</h2>
            <p className="mt-1 text-sm text-muted">{desktop ? 'Manage extensions trusted for this session.' : 'Open Yokai desktop to add and manage local extensions.'}</p>
          </div>
          {desktop && <div className="flex flex-wrap gap-2">
            {hasOtherExtensions && <Button variant="secondary" disabled={actions.isPending} onClick={() => actions.mutate({ kind: 'add-example' })}>Add Hello Yokai</Button>}
            <Button variant="secondary" disabled={actions.isPending} onClick={() => actions.mutate({ kind: 'add-folder' })}>
              <FolderIcon size={15} aria-hidden="true" />Add folder
            </Button>
          </div>}
        </header>
        {data?.extensions.length === 0 && <section className="empty-state">
          <BlocksIcon size={21} className="text-muted" aria-hidden="true" />
          <div>
            <h3 className="font-semibold">No extensions added.</h3>
            <p className="mt-1 max-w-md text-sm leading-relaxed text-muted">
              {desktop ? 'Start with Hello Yokai to try an extension command, view, and tool.' : 'The desktop app includes Hello Yokai to help you get started.'}
            </p>
          </div>
          {desktop && <Button variant="primary" disabled={actions.isPending} onClick={() => actions.mutate({ kind: 'add-example' })}>Add Hello Yokai</Button>}
        </section>}
        {Boolean(data?.extensions.length) && <ul role="list" className="mt-5 grid gap-2">
          {data?.extensions.map((item) => <li key={item.id}>
            <Link to={paths.extension} params={{ extensionId: item.id }}
              className="ui-surface ui-control flex min-w-0 items-center gap-3 p-3 hover:border-edge hover:bg-raised">
              <span className="grid size-9 shrink-0 place-items-center rounded-lg border border-edge bg-selected"><BlocksIcon size={16} aria-hidden="true" /></span>
              <span className="min-w-0 flex-1 break-words"><strong className="block text-sm">{item.name}</strong>
                <code className="block text-xs text-muted">{item.id} · {item.version}</code></span>
              <span className="rounded-md border border-line bg-inset px-2 py-1 text-xs text-muted">{statusLabels[item.status]}</span>
              <ChevronRightIcon size={14} className="shrink-0" aria-hidden="true" />
            </Link>
          </li>)}
        </ul>}
      </>}
    </div>
  </WorkspaceFrame>;
}
