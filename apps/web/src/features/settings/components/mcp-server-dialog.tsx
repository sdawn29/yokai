import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Button, GlobeIcon, IconButton, Loading, Modal, Notice, PlusIcon, Segments, TerminalIcon, TextareaField, TextField, TrashIcon,
} from '@yokai/ui';
import type { McpConfig, McpRecord } from '@yokai/workbench-contract';
import { workbenchClient } from '../../../platform/client';
import { buildServer, commandLine, draftOf, emptyDraft, isSecret, parseServer, reference, suggestName } from '../model/mcp-draft';
import type { McpDraft, McpField, McpSource } from '../model/mcp-draft';
import { SettingEmpty, SettingRows } from './rows';

const sources: { value: McpSource; label: string }[] = [
  { value: 'url', label: 'URL' }, { value: 'command', label: 'Command' }, { value: 'json', label: 'JSON' },
  { value: 'agents', label: 'Your agents' },
];
const example = '{\n  "mcpServers": {\n    "name": { "url": "https://" }\n  }\n}';

interface Props {
  /** The server being edited. Without it a server is added. */
  server?: McpRecord;
  project?: string;
  /** Names already used in this scope. */
  taken: string[];
  onClose(): void;
}

export function McpServerDialog({ open, ...props }: Props & { open: boolean }) {
  return <Modal title={props.server ? 'Edit server' : 'Add server'} open={open} onOpenChange={(next) => { if (!next) props.onClose(); }}>
    {open && <ServerForm {...props} />}
  </Modal>;
}

function ServerForm({ server, project, taken, onClose }: Props) {
  const [draft, set] = useState<McpDraft>(() => server ? draftOf(server.name, server.transport) : emptyDraft);
  const [tried, attempt] = useState(false);
  const client = useQueryClient();
  const save = useMutation({
    mutationFn: (config: McpConfig) => workbenchClient.mcp({ action: 'save', config,
      ...(server && { previous: { id: server.id, revision: server.revision } }) }),
    onSuccess: async () => { await client.invalidateQueries({ queryKey: ['mcp'] }); onClose(); },
  });
  const found = useQuery({ queryKey: ['mcp-found'], queryFn: () => workbenchClient.mcp({ action: 'discover' }),
    enabled: draft.source === 'agents', gcTime: 0 });
  const patch = (next: Partial<McpDraft>) => set((current) => ({ ...current, ...next }));
  const local = draft.source === 'command';
  const form = draft.source === 'url' || local;
  const target = local ? draft.command : draft.url;
  const { errors, config } = buildServer(draft, project, taken);
  const pasted = parseServer(draft.text);
  const noun = local ? 'Variable' : 'Header';

  const type = (value: string) => patch({ ...(local ? { command: value } : { url: value }),
    ...(!draft.named && { name: suggestName(draft.source, value) }) });
  const field = (index: number, next: Partial<McpField>) =>
    patch({ fields: draft.fields.map((item, i) => i === index ? { ...item, ...next } : item) });
  const choose = (source: McpSource) => {
    // A saved server opens as the JSON it was written from, so settings without a field stay editable.
    if (source === 'json' && server && config) {
      return patch({ source, text: JSON.stringify({ mcpServers: { [config.name]: config.transport } }, null, 2) });
    }
    patch({ source, ...(!draft.named && (source === 'url' || source === 'command')
      && { name: suggestName(source, source === 'url' ? draft.url : draft.command) }) });
  };

  return <form noValidate className="mt-3 grid min-w-0 gap-4" onSubmit={(event) => {
    event.preventDefault();
    if (!form) return;
    attempt(true);
    if (config) save.mutate(config);
  }}>
    <Segments label={server ? 'Edit as' : 'Add from'} value={draft.source} onChange={choose}
      options={server ? sources.filter(({ value }) => value !== 'agents') : sources} />
    {form && <>
      <div className="grid gap-1">
        <TextField label={local ? 'Command' : 'Server URL'} value={target} onValueChange={type} spellCheck={false} className="font-mono"
          placeholder={local ? 'npx -y @example/server' : 'https://mcp.example.com/mcp'} error={tried ? errors.target : undefined} />
        <p className="text-xs text-muted">{local ? 'Runs on this Mac when an agent uses it.'
          : 'If the server needs an account, sign in after adding it.'}</p>
      </div>
      <TextField label="Name" value={draft.name} spellCheck={false} onValueChange={(name) => patch({ name, named: Boolean(name) })}
        error={tried || draft.named ? errors.name : undefined} />
      <div className="grid min-w-0 gap-2">
        {draft.fields.map((item, i) => {
          const secret = isSecret(item.key);
          return <div className="flex min-w-0 items-end gap-2" key={i}>
            <div className="min-w-0 flex-1"><TextField label={noun} value={item.key} spellCheck={false} className="font-mono"
              onValueChange={(key) => field(i, { key })} /></div>
            <div className="min-w-0 flex-1"><TextField label={secret ? 'Kept in Keychain' : 'Value'} spellCheck={false}
              className="font-mono" readOnly={secret} value={secret ? reference(item) : item.value}
              onValueChange={(value) => field(i, { value })} /></div>
            <span className="flex h-8 items-center"><IconButton type="button" label={`Remove ${noun.toLowerCase()}`}
              onClick={() => patch({ fields: draft.fields.filter((_, j) => j !== i) })}><TrashIcon size={16} /></IconButton></span>
          </div>;
        })}
        {errors.fields && <Notice form="line">{errors.fields}</Notice>}
        {draft.fields.some((item) => isSecret(item.key)) && <p className="text-xs text-muted">You’ll enter secret values after adding the server.</p>}
        <div><Button type="button" variant="secondary" onClick={() => patch({ fields: [...draft.fields, { key: '', value: '' }] })}>
          <PlusIcon size={16} />{local ? 'Add environment variable' : 'Add header'}</Button></div>
      </div>
      {server && <p className="text-xs text-muted">Saving clears saved credentials and overrides.</p>}
      {tried && errors.form && <Notice>{errors.form}</Notice>}
      {save.error && <Notice>{save.error.message}</Notice>}
    </>}
    {draft.source === 'json' && <TextareaField label="Paste a server’s configuration" rows={8} className="font-mono text-xs"
      spellCheck={false} placeholder={example} value={draft.text} onValueChange={(text) => patch({ text })}
      error={draft.text.trim() && !pasted ? 'Paste one server with a url or a command' : undefined} />}
    {draft.source === 'agents' && (found.isPending ? <Loading>Loading servers</Loading>
      : found.error ? <Notice>{found.error.message}</Notice>
      : !found.data.found.length ? <SettingEmpty>No servers found in your agents</SettingEmpty>
      : <SettingRows rows={found.data.found.map(({ name, transport }, i) => ({
        id: `${i}-${name}`, label: name, icon: 'url' in transport ? <GlobeIcon size={16} /> : <TerminalIcon size={16} />,
        description: <span className="font-mono">{'url' in transport ? transport.url : commandLine(transport.command, transport.args)}</span>,
        control: <Button type="button" variant="secondary" aria-label={'Use ' + name}
          onClick={() => set(draftOf(name, transport))}>Use</Button>,
      }))} />)}
    <div className="flex justify-end gap-2">
      <Button type="button" variant="secondary" onClick={onClose}>Cancel</Button>
      {form && <Button type="submit" variant="primary" disabled={save.isPending}>{server ? 'Save' : 'Add server'}</Button>}
      {draft.source === 'json' && <Button type="button" variant="primary" disabled={!pasted} onClick={() => { if (pasted) set(pasted); }}>Continue</Button>}
    </div>
  </form>;
}
