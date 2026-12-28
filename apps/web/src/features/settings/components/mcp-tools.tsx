import { useState } from 'react';
import { useNavigate, useSearch } from '@tanstack/react-router';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  ActionMenu, Button, CopyButton, Disclosure, EllipsisIcon, GlobeIcon, Loading, LockIcon, Notice, PencilIcon, PlusIcon, RetryIcon,
  Select, Switch, TerminalIcon, TrashIcon, UserIcon, XIcon,
} from '@yokai/ui';
import { mcpVariables } from '@yokai/workbench-contract';
import type { Actions } from '@yokai/workbench-contract';
import { paths } from '../../../config/constants';
import { remote, workbenchClient } from '../../../platform/client';
import { useProjects } from '../../projects';
import { useAgentSnapshot } from '../../sessions';
import { commandLine } from '../model/mcp-draft';
import { McpServerDialog } from './mcp-server-dialog';
import { SettingEmpty, SettingRows, SettingSection } from './rows';

type Command = Actions['mcp']['args'];
type Server = Actions['mcp']['result']['servers'][number];
const note = 'Idle threads reconnect to pick up changes.';

/** Whose servers the page shows. It lives in the address, where `/tools` sets it too. */
export function ToolScope() {
  const projects = useProjects().data ?? [];
  const threads = useAgentSnapshot().data?.sessions ?? [];
  const { toolProject, toolThread } = useSearch({ strict: false });
  const navigate = useNavigate();
  if (remote || workbenchClient.mode !== 'desktop') return null;
  const choose = (project?: string, thread?: string) => {
    void navigate({ to: paths.settings, search: { panel: 'tools', toolProject: project, toolThread: thread }, replace: true });
  };
  return <>
    <Select label="Project" variant="filled" align="end" value={toolProject ?? ''}
      items={[{ value: '', label: 'This Mac' }, ...projects.map(({ id, name }) => ({ value: id, label: name }))]}
      onValueChange={(id) => choose(id || undefined)} />
    <Select label="Thread" variant="filled" align="end" value={toolThread ?? ''}
      items={[{ value: '', label: 'All threads' }, ...threads.filter((thread) => thread.projectId === toolProject && !thread.movedTo)
        .map(({ id, title }) => ({ value: id, label: title }))]}
      onValueChange={(id) => choose(toolProject, id || undefined)} />
  </>;
}

export function McpTools() {
  const { toolProject: project, toolThread: thread } = useSearch({ strict: false });
  const [editor, edit] = useState<{ server?: Server }>();
  const client = useQueryClient();
  const local = !remote && workbenchClient.mode === 'desktop';
  const query = useQuery({ queryKey: ['mcp', project, thread], enabled: local || remote,
    queryFn: () => workbenchClient.mcp({ action: 'list', ...(project && { project }), ...(thread && { thread }) }) });
  const change = useMutation({ mutationFn: (args: Command) => workbenchClient.mcp(args),
    onSuccess: () => client.invalidateQueries({ queryKey: ['mcp'] }) });
  const busy = change.isPending;
  const state = query.isPending && (local || remote) ? <Loading>Loading servers</Loading>
    : query.error ? <Notice>{query.error.message}</Notice> : undefined;

  if (remote) return <SettingSection label="MCP servers" id="settings-mcp" note="Manage servers on the host Mac.">
    {state ?? (query.data?.summaries?.length ? <SettingRows rows={query.data.summaries.map((server) => ({
      id: server.id, label: server.name, description: server.effective ? server.status || 'Enabled' : 'Disabled',
    }))} /> : <SettingEmpty>No MCP servers</SettingEmpty>)}
  </SettingSection>;
  if (!local) return <SettingSection label="MCP servers" id="settings-mcp">
    <SettingEmpty>Manage servers on the host Mac</SettingEmpty>
  </SettingSection>;

  const row = (server: Server) => {
    const { id, revision, transport, name, effective, overridden, tools, status } = server;
    const ref = { id, revision };
    const http = 'url' in transport;
    const inherited = Boolean(thread || (project && !server.project));
    const secrets = mcpVariables(transport);
    const signsIn = http && !transport.headers;
    const scope = { ...(!server.project && project && { project }), ...(thread && { thread }) };
    const failed = status.startsWith('Could');
    const items = [
      { value: 'test', label: 'Test connection', icon: <RetryIcon size={16} />, disabled: busy },
      { value: 'edit', label: 'Edit', icon: <PencilIcon size={16} />, disabled: busy },
      ...secrets.map((variable) => ({ value: 'secret:' + variable, label: 'Set ' + variable, icon: <LockIcon size={16} />, disabled: busy })),
      ...(signsIn ? [{ value: 'login', label: server.oauth ? 'Reconnect' : 'Sign in', icon: <UserIcon size={16} />, disabled: busy }] : []),
      ...(server.oauth || secrets.length ? [{ value: 'logout', label: server.oauth ? 'Sign out' : 'Clear credentials',
        icon: <XIcon size={16} />, disabled: busy }] : []),
      { value: 'remove', label: 'Remove', icon: <TrashIcon size={16} />, disabled: busy, danger: true, separated: true },
    ];
    const act = (value: string) => {
      if (value === 'edit') edit({ server });
      else if (value.startsWith('secret:')) change.mutate({ action: 'secret', ...ref, variable: value.slice(7) });
      else if (value === 'test' || value === 'login' || value === 'logout' || value === 'remove') change.mutate({ action: value, ...ref });
    };
    return {
      id, label: name, icon: http ? <GlobeIcon size={16} /> : <TerminalIcon size={16} />,
      description: <>
        <span className="block font-mono">{http ? transport.url : commandLine(transport.command, transport.args)}</span>
        <span className="block text-subtle">{http ? 'HTTP' : 'Local'} · {server.project ? 'Project' : 'This Mac'}</span>
      </>,
      ...(overridden && { reset: () => change.mutate({ action: 'toggle', ...ref, ...(project && { project }), ...(thread && { thread }), enabled: null }),
        resetLabel: 'Reset ' + name }),
      control: <>
        <Switch aria-label={'Enable ' + name} checked={effective} readOnly={busy || (inherited && !server.enabled)}
          onCheckedChange={(enabled) => change.mutate({ action: 'toggle', ...ref, ...scope, enabled })} />
        {!inherited && <CopyButton label={'Copy configuration for ' + name} onCopy={() => workbenchClient.agents.copyReplyCode(
          JSON.stringify({ mcpServers: { [name]: transport } }, null, 2))} />}
        {!inherited && <ActionMenu label={'Actions for ' + name} trigger={<EllipsisIcon size={16} />} items={items} onAction={act} />}
      </>,
      below: failed ? <div className="flex flex-wrap items-center gap-2 ps-7">
        <Notice form="line">{status}</Notice>
        {!inherited && signsIn && <Button variant="secondary" disabled={busy} onClick={() => act('login')}><UserIcon size={16} />Sign in</Button>}
      </div> : tools.length ? <Disclosure className="min-w-0 ps-5" triggerClassName="w-auto! [&>svg]:ms-0"
        summary={<span className="text-xs text-muted">{tools.length} {tools.length === 1 ? 'tool' : 'tools'}</span>}>
        <ul className="flex min-w-0 flex-wrap gap-x-4 gap-y-1 px-2 pt-1 font-mono text-xs text-muted">
          {tools.map((tool) => <li className="wrap-anywhere" key={tool}>{tool}</li>)}
        </ul>
      </Disclosure> : status ? <p className="ps-7 text-xs text-muted">{status}</p> : undefined,
    };
  };

  return <SettingSection label="MCP servers" id="settings-mcp" note={note}
    action={!thread && <Button variant="secondary" onClick={() => edit({})}><PlusIcon size={16} />Add server</Button>}>
    {state ?? (query.data?.servers.length ? <SettingRows rows={query.data.servers.map(row)} /> : <SettingEmpty>No MCP servers</SettingEmpty>)}
    {busy && <Loading>Updating servers</Loading>}
    {change.error && <Notice>{change.error.message}</Notice>}
    <McpServerDialog open={Boolean(editor)} server={editor?.server} project={project} onClose={() => edit(undefined)}
      taken={(query.data?.servers ?? []).filter((other) => other.id !== editor?.server?.id && other.project === project).map(({ name }) => name)} />
  </SettingSection>;
}
