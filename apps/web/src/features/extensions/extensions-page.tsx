import { Link } from '@tanstack/react-router';
import { BlocksIcon, Button, ChevronRightIcon, EmptyState, FolderIcon, PageHeading, StatusLabel } from '@yokai/ui';
import type { ExtensionSummary, Workbench } from '@yokai/workbench-contract';
import { WorkspaceFrame } from '../../app/workspace-frame';
import { paths, sampleExtension } from '../../config/constants';
import { workbenchClient } from '../../platform/client';
import { useWorkbench } from '../workbench';
import { useExtensionActions, useExtensionCredential } from './data/extension-mutations';

const statusLabels = {
  ready: 'Enabled',
  activating: 'Activating',
  active: 'Active',
  stopping: 'Stopping',
  disabled: 'Disabled',
  failed: 'Failed',
} satisfies Record<ExtensionSummary['status'], string>;

function ExtensionStatus({ status }: { status: ExtensionSummary['status'] }) {
  return <StatusLabel indicator={status === 'disabled' ? 'off' : status === 'active' || status === 'ready' ? 'on' : 'attention'}>
    {statusLabels[status]}
  </StatusLabel>;
}

function ExtensionNavigation({ extensions, selected }: { extensions: ExtensionSummary[]; selected?: string }) {
  return <>
    <h2 className="section-heading">Extensions</h2>
    <nav className="grid gap-0.5" aria-label="Extension pages">
      <Link to={paths.extensions} activeOptions={{ exact: true }} aria-current={!selected ? 'page' : undefined} className="section-link">Installed</Link>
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
  return <section className="mt-3">
    <h3 className="mb-1.5 text-xs font-semibold">Contributions</h3>
    {commands.length + views.length + tools.length === 0
      ? <p className="text-sm text-muted">No contributions are currently available.</p>
      : <ul role="list" className="ui-list text-[13px]">
          {commands.map(({ id, title }) => <li key={id} className="ui-row justify-between">
            <span className="min-w-0 break-words">{title}</span><span className="text-xs text-muted">Command</span>
          </li>)}
          {views.map(({ id, title }) => <li key={id}>
            <Link to={paths.view} params={{ viewId: id }} className="ui-list-link justify-between">
              <span className="min-w-0 break-words">{title}</span><span className="flex items-center gap-2 text-xs text-muted">View<ChevronRightIcon size={13} /></span>
            </Link>
          </li>)}
          {tools.map(({ id, title }) => <li key={id}>
            <Link to={paths.tool} params={{ toolId: id }} className="ui-list-link justify-between">
              <span className="min-w-0 break-words">{title}</span><span className="flex items-center gap-2 text-xs text-muted">Tool<ChevronRightIcon size={13} /></span>
            </Link>
          </li>)}
        </ul>}
  </section>;
}

function ExtensionCredential({ id, endpoint }: { id: string; endpoint: string }) {
  const credential = useExtensionCredential();
  return <section className="mt-3" aria-label="Extension credential">
    <h3 className="mb-1.5 text-xs font-semibold">Credential</h3>
    <div className="ui-list text-[13px]">
      <div className="ui-row flex-wrap justify-between">
        <div className="min-w-0 flex-1 basis-48">
          <div>Bearer token</div>
          <code className="block wrap-break-word text-xs text-muted">{endpoint}</code>
        </div>
        <div className="flex flex-wrap gap-1.5">
          <Button variant="secondary" focusableWhenDisabled disabled={credential.isPending}
            onClick={() => credential.mutate({ id, action: 'set' })}>Set token</Button>
          <Button variant="secondary" focusableWhenDisabled disabled={credential.isPending}
            onClick={() => credential.mutate({ id, action: 'remove' })}>Remove token</Button>
        </div>
      </div>
    </div>
    {credential.error && <p role="alert" className="mt-1 text-sm">{credential.error.message}</p>}
    {credential.data && <p role="status" className="mt-1 text-xs text-muted">
      {credential.data === 'saved' ? 'Token saved in macOS Keychain.' : 'Token removed from macOS Keychain.'}
    </p>}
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
        <PageHeading title={extension.name} icon={<BlocksIcon size={17} />} metadata={<>
          <ExtensionStatus status={extension.status} />
          <code className="min-w-0 wrap-break-word text-xs text-muted">{extension.id} · {extension.version}</code>
          <span className="text-xs text-subtle">{desktop ? 'Local folder' : 'Sample data'}</span>
        </>} actions={<Button variant="secondary" disabled={!desktop || actions.isPending || extension.status === 'stopping'}
            onClick={() => actions.mutate({ kind: 'enable', id: extension.id, enabled: !enabled })}>
            {enabled ? 'Disable' : 'Enable'}
          </Button>} />
        {extension.error && <p role="alert" className="mt-3 text-sm">{extension.error.code} · {extension.error.message}</p>}
        {desktop && extension.credentialEndpoint && <ExtensionCredential
          key={extension.id} id={extension.id} endpoint={extension.credentialEndpoint} />}
        <ExtensionContributions extensionId={extension.id} data={data} />
        {extension.logs.length > 0 && <details className="mt-2 text-[13px]">
          <summary className="cursor-pointer py-1 font-medium">Extension logs</summary>
          <pre className="ui-inset mt-1 whitespace-pre-wrap break-words p-2 text-xs leading-5 text-muted">{extension.logs.join('\n')}</pre>
        </details>}
      </> : !isPending && !error && <EmptyState title="Extension unavailable" icon={<BlocksIcon size={17} />}
        action={<Link to={paths.extensions} className="action-link">Back to installed extensions</Link>} />) : <>
        <PageHeading title="Installed extensions" icon={<BlocksIcon size={17} />}
          description={desktop ? 'Manage extensions trusted for this session.' : 'Open Yokai desktop to add and manage local extensions.'}
          actions={desktop && <>
            {hasOtherExtensions && <Button variant="secondary" disabled={actions.isPending} onClick={() => actions.mutate({ kind: 'add-example' })}>Add Hello Yokai</Button>}
            <Button variant="secondary" disabled={actions.isPending} onClick={() => actions.mutate({ kind: 'add-folder' })}>
              <FolderIcon size={15} aria-hidden="true" />Add folder
            </Button>
          </>} />
        {data?.extensions.length === 0 && <div className="mt-4"><EmptyState heading="h3" title="No extensions added."
          description={desktop ? 'Start with Hello Yokai to try an extension command, view, and tool.' : 'The desktop app includes Hello Yokai to help you get started.'}
          action={desktop && <Button variant="primary" disabled={actions.isPending} onClick={() => actions.mutate({ kind: 'add-example' })}>Add Hello Yokai</Button>} />
        </div>}
        {Boolean(data?.extensions.length) && <ul role="list" className="ui-list mt-4">
          {data?.extensions.map((item) => <li key={item.id}>
            <Link to={paths.extension} params={{ extensionId: item.id }}
              className="ui-list-link">
              <span className="ui-emblem"><BlocksIcon size={15} aria-hidden="true" /></span>
              <span className="min-w-0 flex-1 break-words"><strong className="block text-[13px]">{item.name}</strong>
                <code className="block text-xs text-muted">{item.id} · {item.version}</code></span>
              <ExtensionStatus status={item.status} />
              <ChevronRightIcon size={14} className="shrink-0" aria-hidden="true" />
            </Link>
          </li>)}
        </ul>}
      </>}
    </div>
  </WorkspaceFrame>;
}
