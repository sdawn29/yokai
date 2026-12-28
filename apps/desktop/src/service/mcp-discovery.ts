import { homedir } from 'node:os';
import path from 'node:path';
import { open } from 'node:fs/promises';
import { constants } from 'node:fs';
import { mcpConfig, mcpValueAllowed } from '@yokai/workbench-contract';
import type { McpConfig } from '@yokai/workbench-contract';

/** Only simple single-line TOML fields. Never forward credentials or opaque command arguments. */
export function candidates(text: string, toml: boolean) {
  const entries: Record<string, Record<string, unknown>> = Object.create(null);
  if (toml) {
    let current: Record<string, unknown> | undefined;
    for (const line of text.split('\n').map(s => s.trim())) {
      if (line.startsWith('[')) {
        const name = /^\[mcp_servers\.([a-z0-9_-]+)\]$/.exec(line)?.[1];
        current = name ? entries[name] = {} : undefined;
      } else if (current) {
        const field = /^(command|url)\s*=\s*("[^"]*")$/.exec(line);
        if (field) current[field[1]!] = JSON.parse(field[2]!);
      }
    }
  } else Object.assign(entries, JSON.parse(text)?.mcpServers);
  return Object.entries(entries).flatMap(([name, raw]) => {
    if (!raw || typeof raw !== 'object') return [];
    // Retain references only. A literal value must be provided again through the host.
    const reference = /\$\{(?:env:)?[A-Za-z_][A-Za-z0-9_]{0,63}(?::-[^{}]*)?\}/;
    const references = (value: unknown) => Object.fromEntries(Object.entries(value && typeof value === 'object' ? value : {})
      .filter(([name, v]) => typeof v === 'string' && /^(?:Bearer )?$/.test(v.replace(reference, '')) && reference.test(v) && mcpValueAllowed(name, v)));
    const headers = references(raw.headers);
    const env = references(raw.env);
    const transport = typeof raw.url === 'string'
      ? { url: raw.url, ...(Object.keys(headers).length && { headers }) }
      : { command: raw.command, ...(Object.keys(env).length && { env }) };
    const parsed = mcpConfig.safeParse({ name, transport });
    return parsed.success ? [parsed.data] : [];
  });
}

export async function discoverServers() {
  const found: McpConfig[] = [];
  for (const file of ['.claude.json', '.cursor/mcp.json', '.codex/config.toml', '.grok/config.toml']) {
    try {
      const handle = await open(path.join(homedir(), file), constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK);
      try {
        const stat = await handle.stat();
        if (!stat.isFile() || stat.size > 262144) continue;
        const data = Buffer.alloc(262145);
        const { bytesRead } = await handle.read(data);
        if (bytesRead <= 262144) found.push(...candidates(data.toString('utf8', 0, bytesRead), file.endsWith('.toml')));
      } finally { await handle.close(); }
    } catch { /* Missing or unrecognized provider configuration. */ }
  }
  return found.slice(0, 64);
}
