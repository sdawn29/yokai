import type { McpApp } from '@yokai/workbench-contract';

/**
 * The policy of one app, from the domains its server declared (MCP Apps, 2026-01-26). Scripts may compile code and
 * start workers, which mapping and charting libraries need; the frame has no origin and nothing of Yokai's to reach.
 */
export function appPolicy({ connectDomains = [], resourceDomains = [] }: McpApp['csp']) {
  const own = resourceDomains.join(' ');
  return [
    "default-src 'none'", `script-src 'unsafe-inline' 'unsafe-eval' blob: ${own}`, `style-src 'unsafe-inline' ${own}`,
    `img-src data: blob: ${own}`, `font-src data: ${own}`, `media-src data: blob: ${own}`,
    `connect-src data: blob: ${connectDomains.join(' ')}`,
    // What a module worker imports is held to this, not to script-src.
    `worker-src blob: ${own}`,
    "object-src 'none'", "frame-src 'none'", "base-uri 'none'", "form-action 'none'",
  ].join('; ');
}

function hostContext(width: number, maxHeight: number) {
  const root = getComputedStyle(document.documentElement);
  const color = (name: string) => root.getPropertyValue(`--color-${name}`);
  return {
    theme: root.colorScheme.includes('dark') ? 'dark' : 'light', displayMode: 'inline', availableDisplayModes: ['inline'],
    platform: 'desktop', locale: navigator.language, containerDimensions: { width, maxHeight },
    styles: { variables: {
      '--color-background-primary': color('canvas'), '--color-background-secondary': color('raised'),
      '--color-text-primary': color('ink'), '--color-text-secondary': color('muted'), '--color-border-primary': color('line'),
      '--font-sans': 'system-ui, sans-serif',
    } },
  };
}

export interface AppHost {
  send(message: object): void;
  width(): number;
  maxHeight: number;
  resize(height: number): void;
  openLink(url: string): void;
  /** Puts text in the person's message box. It is theirs to read and send. */
  message(text: string): void;
}

/**
 * Answers one JSON-RPC message from an app. It is offered no way to call its server or to speak to the agent:
 * those are refused, so that an app can do no more than a page the agent drew.
 */
export function answerApp(data: unknown, app: McpApp, host: AppHost) {
  const { jsonrpc, id, method, params } = (data ?? {}) as { jsonrpc?: unknown; id?: unknown; method?: unknown; params?: Record<string, unknown> };
  if (jsonrpc !== '2.0' || typeof method !== 'string') return;
  const reply = (result: object) => host.send({ jsonrpc: '2.0', id, result });
  const refuse = (code: number, message: string) => host.send({ jsonrpc: '2.0', id, error: { code, message } });
  if (method === 'ui/notifications/initialized') {
    host.send({ jsonrpc: '2.0', method: 'ui/notifications/tool-input', params: { arguments: JSON.parse(app.input) } });
    host.send({ jsonrpc: '2.0', method: 'ui/notifications/tool-result', params: JSON.parse(app.result) });
  } else if (method === 'ui/notifications/size-changed') {
    if (typeof params?.height === 'number' && Number.isFinite(params.height)) host.resize(params.height);
  } else if (id === undefined) {
    return;
  } else if (method === 'ui/initialize') {
    reply({ protocolVersion: '2026-01-26', hostInfo: { name: 'Yokai', version: '1.0.0' },
      hostCapabilities: { openLinks: {}, sandbox: { csp: app.csp } }, hostContext: hostContext(host.width(), host.maxHeight) });
  } else if (method === 'ping') {
    reply({});
  } else if (method === 'ui/request-display-mode') {
    reply({ mode: 'inline' });
  } else if (method === 'ui/open-link' && typeof params?.url === 'string') {
    host.openLink(params.url);
    reply({});
  } else if (method === 'ui/message') {
    const content = [params?.content].flat() as { type?: unknown; text?: unknown }[];
    const text = content.flatMap((block) => block?.type === 'text' && typeof block.text === 'string' ? [block.text] : []).join('\n');
    if (!text) return refuse(-32000, 'Invalid message format');
    host.message(text);
    reply({});
  } else {
    refuse(-32601, 'Yokai does not support this.');
  }
}
