import type { ReactNode } from 'react';
import { Link, useNavigate } from '@tanstack/react-router';
import { BlocksIcon, Button, ChevronRightIcon, EmptyState, FolderIcon, PageGroup, PageHeading, StatusLabel, Disclosure, CommandIcon, CodeIcon, Notice } from '@yokai/ui';
import type { ExtensionSummary, Workbench } from '@yokai/workbench-contract';
import { PageLoading, PageUnavailable } from '../../app/page-state';
import { WorkspaceFrame } from '../../app/workspace-frame';
import { paths, sampleExtension } from '../../config/constants';
import { workbenchClient } from '../../platform/client';
import { HomeSidebar } from '../sessions';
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
  return <StatusLabel tint indicator={status === 'disabled' ? 'off' : status === 'active' || status === 'ready' ? 'on' : status === 'failed' ? 'failed' : 'running'}>
    {statusLabels[status]}
  </StatusLabel>;
}

const ownsContribution = (extensionId: string, contributionId: string) => contributionId.startsWith(extensionId + '.');

function ContributionRow({ icon, title, kind }: { icon: ReactNode; title: string; kind: string }) {
  return <>
    <span aria-hidden="true" className="shrink-0 text-subtle">{icon}</span>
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
      ? <p className="ui-list px-3 py-3 text-ui text-muted">Nothing yet. An extension adds its commands, views and tools once it is enabled.</p>
      : <ul role="list" className="ui-list text-ui">
          {commands.map(({ id, title }) => <li key={id} className="ui-row gap-3 py-2">
            <ContributionRow icon={<CommandIcon />} title={title} kind="Command" />
          </li>)}
          {views.map(({ id, title }) => <li key={id}>
            <Link to={paths.view} params={{ viewId: id }} className="ui-list-link gap-3 py-2">
              <ContributionRow icon={<BlocksIcon />} title={title} kind="View" /><ChevronRightIcon size={12} className="shrink-0 text-subtle" />
            </Link>
          </li>)}
          {tools.map(({ id, title, sideEffects }) => <li key={id}>
            <Link to={paths.tool} params={{ toolId: id }} className="ui-list-link gap-3 py-2">
              <ContributionRow icon={<CodeIcon />} title={title} kind={'Tool · ' + effectLabels[sideEffects]} /><ChevronRightIcon size={12} className="shrink-0 text-subtle" />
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
          <Button variant="danger" focusableWhenDisabled disabled={credential.isPending}
            onClick={() => credential.mutate({ id, action: 'remove' })}>Remove token</Button>
          <Button variant="primary" focusableWhenDisabled disabled={credential.isPending}
            onClick={() => credential.mutate({ id, action: 'set' })}>Set token</Button>
        </div>
      </div>
    </div>
    {credential.error && <Notice>{credential.error.message}</Notice>}
    {credential.data && <p role="status" className="text-xs text-muted">
      {credential.data === 'saved' ? 'Token saved in macOS Keychain.' : 'Token removed from macOS Keychain.'}
    </p>}
  </section>;
}

export function ExtensionsPage({ extensionId }: { extensionId?: string }) {
  const { data, isPending, error } = useWorkbench();
  const actions = useExtensionActions();
  const navigate = useNavigate();
  const extension = data?.extensions.find(({ id }) => id === extensionId);
  const desktop = workbenchClient.mode === 'desktop';
  const hasOtherExtensions = Boolean(data?.extensions.length) && !data?.extensions.some(({ id }) => id === sampleExtension.id);
  const enabled = extension && (extension.status === 'ready' || extension.status === 'active' || extension.status === 'activating');
  const addFolder = () => { if (!actions.isPending) actions.mutate({ kind: 'add-folder' }); };

  return <WorkspaceFrame section="Extensions" title={extensionId ? extension?.name ?? 'Extensions' : 'Installed'}
    parent={!extensionId || extension ? 'Extensions' : undefined} heading={Boolean(extensionId && !extension)}
    sidebar={<HomeSidebar />}>
    <div className="page-content">
      {isPending && <PageLoading>Loading extensions</PageLoading>}
      {(error || actions.error) && <Notice>{(error ?? actions.error)?.message}</Notice>}
      {extensionId ? (extension && data ? <>
        <PageHeading title={extension.name} metadata={<>
          <ExtensionStatus status={extension.status} />
          <span aria-hidden="true">·</span><span>{extension.version}</span>
          <span aria-hidden="true">·</span><span>{desktop ? 'Local folder' : 'Sample data'}</span>
          <span aria-hidden="true">·</span><code className="min-w-0 wrap-break-word">{extension.id}</code>
        </>} actions={<>
          <Button variant="danger" disabled={!desktop || actions.isPending || extension.status === 'stopping'}
            onClick={() => actions.mutate({ kind: 'remove', id: extension.id }, {
              onSuccess: (result) => { if (result === 'removed') void navigate({ to: paths.extensions }); },
            })}>Remove</Button>
          <Button variant="secondary" disabled={!desktop || actions.isPending || extension.status === 'stopping'}
            onClick={() => actions.mutate({ kind: 'enable', id: extension.id, enabled: !enabled })}>
            {enabled ? 'Disable' : 'Enable'}
          </Button>
        </>} />
        {extension.error && <Notice title="The extension failed">{extension.error.code} · {extension.error.message}</Notice>}
        {desktop && extension.credentialEndpoint && <ExtensionCredential
          key={extension.id} id={extension.id} endpoint={extension.credentialEndpoint} />}
        <ExtensionContributions extensionId={extension.id} data={data} />
        {extension.logs.length > 0 && <Disclosure summary="Extension logs" className="text-ui" triggerClassName="font-medium">
          <pre className="ui-inset mt-1 whitespace-pre-wrap break-words p-2 text-xs leading-5 text-muted">{extension.logs.join('\n')}</pre>
        </Disclosure>}
      </> : !isPending && !error && <PageUnavailable title="Extension unavailable" description="It is not installed."
        action={<Link to={paths.extensions} className="action-link">Back to installed extensions</Link>} />) : <>
        <PageHeading title="Installed extensions"
          description={desktop ? 'Manage the extensions you trust.' : 'Open Yokai desktop to add and manage local extensions.'}
          actions={desktop && <>
            {hasOtherExtensions && <Button variant="secondary" disabled={actions.isPending} onClick={() => actions.mutate({ kind: 'add-example' })}>Add Hello Yokai</Button>}
            <Button variant="secondary" disabled={actions.isPending} onClick={addFolder}>
              <FolderIcon size={16} aria-hidden="true" />Add folder
            </Button>
          </>} />
        {data?.extensions.length === 0 && <EmptyState title="No extensions yet" icon={<BlocksIcon size={16} />}
          description={desktop ? 'Start with Hello Yokai to try an extension command, view, and tool.' : 'The desktop app includes Hello Yokai to help you get started.'}
          action={desktop && <Button variant="primary" disabled={actions.isPending} onClick={() => actions.mutate({ kind: 'add-example' })}>Add Hello Yokai</Button>} />}
        {Boolean(data?.extensions.length) && <nav aria-label="Extension pages"><ul role="list" className="ui-list">
          {data?.extensions.map((item) => <li key={item.id}>
            <Link to={paths.extension} params={{ extensionId: item.id }}
              aria-label={item.name} aria-description={statusLabels[item.status]} className="ui-list-link gap-3 py-2">
              <BlocksIcon size={16} className="shrink-0 text-subtle" />
              <span className="min-w-0 flex-1 break-words"><strong className="block text-ui font-medium">{item.name}</strong>
                <code className="block text-xs text-subtle">{item.id} · {item.version}</code></span>
              <ExtensionStatus status={item.status} />
              <ChevronRightIcon size={12} className="shrink-0 text-subtle" aria-hidden="true" />
            </Link>
          </li>)}
        </ul></nav>}
      </>}
    </div>
  </WorkspaceFrame>;
}
