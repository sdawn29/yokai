import { Link, useNavigate } from '@tanstack/react-router';
import { BlocksIcon, Button, ChevronRightIcon, CommandIcon, FlatTabs, Notice, StatusLabel, Switch, TrashIcon } from '@yokai/ui';
import type { ExtensionSummary, Workbench } from '@yokai/workbench-contract';
import { paths } from '../../../config/constants';
import type { ExtensionTab } from '../../../config/constants';
import { remote, workbenchClient } from '../../../platform/client';
import { ToolRunner } from '../../tools';
import { useExtensionCredential } from '../data/extension-mutations';
import type { useExtensionActions } from '../data/extension-mutations';
import { ExtensionTile } from './extension-icon';
import { isEnabled } from './extension-list';

function Credential({ id, endpoint, missing, onSaved }: { id: string; endpoint: string; missing: boolean; onSaved(): void }) {
  const credential = useExtensionCredential(onSaved);
  return <section className="grid gap-2" aria-label="Extension credential">
    <div className="ui-list text-ui">
      <div className="ui-row flex-wrap justify-between gap-x-3 py-3">
        <div className="min-w-0 flex-1 basis-48">
          <div>Bearer token</div>
          <div className="text-xs text-subtle">Stored in macOS Keychain. Sent to <code className="wrap-break-word">{endpoint}</code></div>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button variant="danger" focusableWhenDisabled disabled={credential.isPending}
            onClick={() => credential.mutate({ id, action: 'remove' })}>Remove token</Button>
          {!remote && <Button variant={missing ? 'primary' : 'secondary'} focusableWhenDisabled disabled={credential.isPending}
            onClick={() => credential.mutate({ id, action: 'set' })}>Set token</Button>}
        </div>
      </div>
    </div>
    {remote && <p className="text-xs text-muted">Set the token on your Mac. With no screen on it, run <code className="wrap-break-word">pnpm yokai token {id}</code> there.</p>}
    {credential.error && <Notice>{credential.error.message}</Notice>}
    {credential.data && <p role="status" className="text-xs text-muted">
      {credential.data === 'saved' ? 'Token saved in macOS Keychain.' : 'Token removed from macOS Keychain.'}
    </p>}
  </section>;
}

export function ExtensionDetail({ extension, data, missingToken, tab, toolId, actions, refresh }: {
  extension: ExtensionSummary;
  data: Workbench;
  missingToken: boolean;
  tab?: ExtensionTab;
  toolId?: string;
  actions: ReturnType<typeof useExtensionActions>;
  refresh(): void;
}) {
  const navigate = useNavigate();
  const desktop = workbenchClient.mode === 'desktop';
  const owned = ({ id }: { id: string }) => id.startsWith(extension.id + '.');
  const commands = data.commands.filter(owned);
  const views = data.views.filter(owned);
  const tools = data.tools.filter(owned);
  const credential = desktop ? extension.credentialEndpoint : undefined;
  const enabled = isEnabled(extension);
  const counts = extension.adds;

  const tabs = [
    (tools.length > 0 || Boolean(counts?.tools)) && { value: 'tools' as const, label: 'Tools' },
    (views.length + commands.length > 0 || Boolean(counts && counts.views + counts.commands)) &&
      { value: 'views' as const, label: counts && !counts.commands ? 'Views' : 'Views and commands' },
    Boolean(credential) && { value: 'access' as const, label: 'Access' },
    extension.logs.length > 0 && { value: 'logs' as const, label: 'Logs' },
  ].filter((item) => item !== false);
  const current = tabs.find(({ value }) => value === tab)?.value ?? tabs[0]?.value;
  const tool = tools.find(({ id }) => id === toolId) ?? tools[0];
  const open = (search: { tab?: ExtensionTab; tool?: string }) => {
    void navigate({ to: paths.extension, params: { extensionId: extension.id }, search, replace: true });
  };
  const off = <p className="ui-list px-3 py-3 text-ui text-muted">
    {enabled ? 'Nothing here yet.' : `Turn ${extension.name} on to use what it adds.`}
  </p>;

  return <>
    <header className="flex flex-wrap items-start gap-3">
      <ExtensionTile icon={extension.icon} large />
      <div className="grid min-w-0 flex-1 basis-48 gap-1">
        <h1 className="ui-page-title wrap-break-word">{extension.name}</h1>
        {extension.description && <p className="wrap-break-word text-xs text-muted">{extension.description}</p>}
        <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-subtle">
          {extension.status === 'failed' && <StatusLabel tint indicator="failed">Failed</StatusLabel>}
          {missingToken && enabled && <StatusLabel tint indicator="attention">Token needed</StatusLabel>}
          <span>{extension.version}</span>
          <span aria-hidden="true">·</span><span>{desktop ? 'Local folder' : 'Sample data'}</span>
          <span aria-hidden="true">·</span><code className="min-w-0 wrap-break-word">{extension.id}</code>
        </div>
      </div>
      <div className="flex min-h-control items-center gap-3">
        <Switch aria-label={'Enable ' + extension.name} checked={enabled}
          readOnly={!desktop || actions.isPending || extension.status === 'stopping'}
          onCheckedChange={(next) => actions.mutate({ kind: 'enable', id: extension.id, enabled: next })} />
        <Button variant="danger" disabled={!desktop || actions.isPending || extension.status === 'stopping'}
          onClick={() => actions.mutate({ kind: 'remove', id: extension.id }, {
            onSuccess: (result) => { if (result === 'removed') void navigate({ to: paths.extensions }); },
          })}><TrashIcon size={16} aria-hidden="true" />Remove</Button>
      </div>
    </header>
    {extension.error && <Notice title="The extension failed">{extension.error.code} · {extension.error.message}</Notice>}
    {current && <div className="overflow-x-auto" data-no-scrollbar>
      <FlatTabs label="Extension sections" value={current} tabs={tabs} onChange={(next) => open({ tab: next })} />
    </div>}
    {current === 'tools' && (tool ? <ToolRunner key={tool.id} tool={tool} tabs={tools.length > 1 && <div className="overflow-x-auto" data-no-scrollbar>
      <FlatTabs label="Registered tools" value={tool.id} tabs={tools.map(({ id, title }) => ({ value: id, label: title }))}
        onChange={(id) => open({ tab: 'tools', tool: id })} />
    </div>} /> : off)}
    {current === 'views' && (views.length + commands.length === 0 ? off : <ul role="list" className="ui-list text-ui">
      {views.map(({ id, title }) => <li key={id}>
        <Link to={paths.view} params={{ viewId: id }} className="ui-list-link gap-3">
          <BlocksIcon size={16} aria-hidden="true" className="shrink-0 text-subtle" />
          <span className="min-w-0 flex-1 wrap-break-word">{title}<span className="block text-xs text-subtle">View</span></span>
          <ChevronRightIcon size={12} aria-hidden="true" className="shrink-0 text-subtle" />
        </Link>
      </li>)}
      {commands.map(({ id, title }) => <li key={id} className="ui-row gap-3">
        <CommandIcon size={16} aria-hidden="true" className="shrink-0 text-subtle" />
        <span className="min-w-0 flex-1 wrap-break-word">{title}<span className="block text-xs text-subtle">Command</span></span>
      </li>)}
    </ul>)}
    {current === 'access' && credential && <Credential id={extension.id} endpoint={credential} missing={missingToken} onSaved={refresh} />}
    {current === 'logs' && <pre className="ui-inset whitespace-pre-wrap break-words p-3 text-xs leading-5 text-muted">{extension.logs.join('\n')}</pre>}
  </>;
}
