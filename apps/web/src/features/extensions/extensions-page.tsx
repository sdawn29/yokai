import { Link } from '@tanstack/react-router';
import { BlocksIcon, Button, ChevronRightIcon, EmptyState, FolderIcon, PageGroup, PageHeading, StatusLabel, Disclosure } from '@yokai/ui';
import type { ExtensionSummary, Workbench } from '@yokai/workbench-contract';
import { useLayout } from '../../app/layout-state';
import { SidebarAction, SidebarGroupHeading } from '../../app/sidebar';
import { WorkspaceFrame } from '../../app/workspace-frame';
import { paths, sampleExtension } from '../../config/constants';
import { workbenchClient } from '../../platform/client';
import { SearchLauncher } from '../command-palette';
import { effectLabels } from '../tools';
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
  return <StatusLabel tint indicator={status === 'disabled' ? 'off' : status === 'active' || status === 'ready' ? 'on' : status === 'failed' ? 'failed' : 'attention'}>
    {statusLabels[status]}
  </StatusLabel>;
}

function ExtensionNavigation({ extensions, selected, onAddFolder }: {
  extensions: ExtensionSummary[]; selected?: string; onAddFolder?: () => void;
}) {
  return <>
    {onAddFolder && <SidebarAction icon={<FolderIcon size={16} />} onClick={onAddFolder}>Add folder</SidebarAction>}
    <SearchLauncher />
    <SidebarGroupHeading>Extensions</SidebarGroupHeading>
    <nav className="grid gap-0.5" aria-label="Extension pages">
      <Link to={paths.extensions} activeOptions={{ exact: true }} aria-current={!selected ? 'page' : undefined} className="section-link section-item">Installed</Link>
      {extensions.map((extension) => <Link key={extension.id} to={paths.extension} params={{ extensionId: extension.id }}
        aria-current={selected === extension.id ? 'page' : undefined} className="section-link section-item">
        <BlocksIcon size={16} className="shrink-0" aria-hidden="true" /><span className="truncate">{extension.name}</span>
      </Link>)}
    </nav>
  </>;
}

const ownsContribution = (extensionId: string, contributionId: string) => contributionId.startsWith(extensionId + '.');

function ContributionRow({ title, kind }: { title: string; kind: string }) {
  return <>
    <span className="min-w-0 flex-1 wrap-break-word">
      <span className="block">{title}</span>
      <span className="block text-xs text-subtle">{kind}</span>
    </span>
  </>;
}

function ExtensionContributions({ extensionId, data }: { extensionId: string; data: Workbench }) {
  const commands = data.commands.filter(({ id }) => ownsContribution(extensionId, id));
  const views = data.views.filter(({ id }) => ownsContribution(extensionId, id));
  const tools = data.tools.filter(({ id }) => ownsContribution(extensionId, id));
  return <PageGroup label="What it adds" id="extension-contributions">
    {commands.length + views.length + tools.length === 0
      ? <p className="text-ui text-muted">No contributions are currently available.</p>
      : <ul role="list" className="ui-list text-ui">
          {commands.map(({ id, title }) => <li key={id} className="ui-row py-2.5">
            <ContributionRow title={title} kind="Command" />
          </li>)}
          {views.map(({ id, title }) => <li key={id}>
            <Link to={paths.view} params={{ viewId: id }} className="ui-list-link py-2.5">
              <ContributionRow title={title} kind="View" /><ChevronRightIcon size={14} className="shrink-0 text-subtle" />
            </Link>
          </li>)}
          {tools.map(({ id, title, sideEffects }) => <li key={id}>
            <Link to={paths.tool} params={{ toolId: id }} className="ui-list-link py-2.5">
              <ContributionRow title={title} kind={'Tool · ' + effectLabels[sideEffects]} /><ChevronRightIcon size={14} className="shrink-0 text-subtle" />
            </Link>
          </li>)}
        </ul>}
  </PageGroup>;
}

function ExtensionCredential({ id, endpoint }: { id: string; endpoint: string }) {
  const credential = useExtensionCredential();
  return <section className="grid gap-2" aria-label="Extension credential">
    <h2 className="ui-group-label">Access</h2>
    <div className="ui-list text-ui">
      <div className="ui-row flex-wrap justify-between gap-x-3 py-3">
        <div className="min-w-0 flex-1 basis-48">
          <div>Bearer token</div>
          <div className="text-xs text-subtle">Stored in macOS Keychain. Sent to <code className="wrap-break-word">{endpoint}</code></div>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button focusableWhenDisabled disabled={credential.isPending}
            onClick={() => credential.mutate({ id, action: 'remove' })}>Remove token</Button>
          <Button variant="primary" focusableWhenDisabled disabled={credential.isPending}
            onClick={() => credential.mutate({ id, action: 'set' })}>Set token</Button>
        </div>
      </div>
    </div>
    {credential.error && <p role="alert" className="text-ui">{credential.error.message}</p>}
    {credential.data && <p role="status" className="text-xs text-muted">
      {credential.data === 'saved' ? 'Token saved in macOS Keychain.' : 'Token removed from macOS Keychain.'}
    </p>}
  </section>;
}

export function ExtensionsPage({ extensionId }: { extensionId?: string }) {
  const { data, isPending, error } = useWorkbench();
  const actions = useExtensionActions();
  const leftOpen = useLayout((state) => state.leftOpen);
  const extension = data?.extensions.find(({ id }) => id === extensionId);
  const desktop = workbenchClient.mode === 'desktop';
  const hasOtherExtensions = Boolean(data?.extensions.length) && !data?.extensions.some(({ id }) => id === sampleExtension.id);
  const enabled = extension && (extension.status === 'ready' || extension.status === 'active' || extension.status === 'activating');
  const addFolder = () => { if (!actions.isPending) actions.mutate({ kind: 'add-folder' }); };

  return <WorkspaceFrame section="Extensions" title={extensionId ? extension?.name ?? 'Extensions' : 'Installed'}
    parent={!extensionId || extension ? 'Extensions' : undefined} heading={Boolean(extensionId && !extension)}
    sidebar={<ExtensionNavigation extensions={data?.extensions ?? []} selected={extensionId} onAddFolder={desktop ? addFolder : undefined} />}>
    <div className="page-content">
      {isPending && <p role="status" className="loading-placeholder text-ui text-muted">Loading extensions…</p>}
      {(error || actions.error) && <p role="alert" className="text-ui">{(error ?? actions.error)?.message}</p>}
      {extensionId ? (extension && data ? <>
        <PageHeading title={extension.name} metadata={<>
          <ExtensionStatus status={extension.status} />
          <span aria-hidden="true">·</span><span>{extension.version}</span>
          <span aria-hidden="true">·</span><span>{desktop ? 'Local folder' : 'Sample data'}</span>
          <span aria-hidden="true">·</span><code className="min-w-0 wrap-break-word">{extension.id}</code>
        </>} actions={<Button variant="secondary" disabled={!desktop || actions.isPending || extension.status === 'stopping'}
            onClick={() => actions.mutate({ kind: 'enable', id: extension.id, enabled: !enabled })}>
            {enabled ? 'Disable' : 'Enable'}
          </Button>} />
        {extension.error && <p role="alert" className="text-ui">{extension.error.code} · {extension.error.message}</p>}
        {desktop && extension.credentialEndpoint && <ExtensionCredential
          key={extension.id} id={extension.id} endpoint={extension.credentialEndpoint} />}
        <ExtensionContributions extensionId={extension.id} data={data} />
        {extension.logs.length > 0 && <Disclosure summary="Extension logs" className="text-ui" triggerClassName="font-medium">
          <pre className="ui-inset mt-1 whitespace-pre-wrap break-words p-2 text-xs leading-5 text-muted">{extension.logs.join('\n')}</pre>
        </Disclosure>}
      </> : !isPending && !error && <EmptyState title="Extension unavailable" icon={<BlocksIcon size={17} />}
        action={<Link to={paths.extensions} className="action-link">Back to installed extensions</Link>} />) : <>
        <PageHeading title="Installed extensions"
          description={desktop ? 'Manage extensions trusted for this session.' : 'Open Yokai desktop to add and manage local extensions.'}
          actions={desktop && <>
            {hasOtherExtensions && <Button variant="secondary" disabled={actions.isPending} onClick={() => actions.mutate({ kind: 'add-example' })}>Add Hello Yokai</Button>}
            {!leftOpen && <Button variant="secondary" disabled={actions.isPending} onClick={addFolder}>
              <FolderIcon size={15} aria-hidden="true" />Add folder
            </Button>}
          </>} />
        {data?.extensions.length === 0 && <EmptyState title="No extensions added." icon={<BlocksIcon size={17} />}
          description={desktop ? 'Start with Hello Yokai to try an extension command, view, and tool.' : 'The desktop app includes Hello Yokai to help you get started.'}
          action={desktop && <Button variant="primary" disabled={actions.isPending} onClick={() => actions.mutate({ kind: 'add-example' })}>Add Hello Yokai</Button>} />}
        {Boolean(data?.extensions.length) && <ul role="list" className="ui-list">
          {data?.extensions.map((item) => <li key={item.id}>
            <Link to={paths.extension} params={{ extensionId: item.id }}
              className="ui-list-link py-2.5">
              <span className="min-w-0 flex-1 break-words"><strong className="block text-ui font-medium">{item.name}</strong>
                <code className="block text-xs text-subtle">{item.id} · {item.version}</code></span>
              <ExtensionStatus status={item.status} />
              <ChevronRightIcon size={14} className="shrink-0 text-subtle" aria-hidden="true" />
            </Link>
          </li>)}
        </ul>}
      </>}
    </div>
  </WorkspaceFrame>;
}
