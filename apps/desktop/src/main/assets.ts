/** The workbench's own files, and what each page may load. */
import path from 'node:path';
import { readdir, readFile } from 'node:fs/promises';
import { app, protocol } from 'electron';
import { workbenchHost, workbenchScheme } from '../config/constants';

// The Markdown parser is WebAssembly, which 'wasm-unsafe-eval' lets compile without allowing eval.
const csp = "default-src 'none'; script-src 'self' 'wasm-unsafe-eval'; style-src 'self'; img-src 'self' data:; font-src 'self'; base-uri 'none'; frame-ancestors 'none'; frame-src 'self'; form-action 'none'";
/** Mermaid styles its drawing inline, so it has a page that may do that and can load nothing but its own scripts. */
const diagramCsp = "default-src 'none'; script-src 'self'; style-src 'unsafe-inline'; base-uri 'none'; frame-ancestors 'self'; form-action 'none'";
/** A page an agent drew: its scripts run, sandboxed to no origin, and it loads nothing. */
const visualCsp = "sandbox allow-scripts; default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src data: blob:; font-src data:; base-uri 'none'; frame-ancestors 'self'; form-action 'none'";
export const framePolicies: Record<string, string> = { '/diagram.html': diagramCsp, '/visual.html': visualCsp };
protocol.registerSchemesAsPrivileged([{ scheme: workbenchScheme, privileges: { standard: true, secure: true } }]);

export async function loadWorkbenchAssets() {
  const directory = path.resolve(app.getAppPath(), '../web/dist');
  const assets = await readdir(path.join(directory, 'assets'), { withFileTypes: true });
  const files = ['index.html', 'confirm.html', 'diagram.html', 'visual.html', ...assets.filter((file) => file.isFile()).map((file) => `assets/${file.name}`)];
  const allowed = new Map<string, { body: Uint8Array<ArrayBuffer>; type: string }>();
  const mime: Record<string, string> = {
    '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml',
    '.png': 'image/png', '.woff2': 'font/woff2',
  };
  await Promise.all(files.map(async (file) => {
    const type = mime[path.extname(file)];
    if (type) allowed.set('/' + file, { body: Uint8Array.from(await readFile(path.join(directory, file))), type });
  }));
  protocol.handle(workbenchScheme, (request) => {
    const url = new URL(request.url);
    const asset = request.method === 'GET' && url.host === workbenchHost && !url.search && allowed.get(url.pathname);
    if (!asset) return new Response(null, { status: 404 });
    return new Response(asset.body, {
      headers: { 'Content-Type': asset.type, 'Content-Security-Policy': framePolicies[url.pathname] ?? csp, 'X-Content-Type-Options': 'nosniff', 'X-DNS-Prefetch-Control': 'off' },
    });
  });
}
