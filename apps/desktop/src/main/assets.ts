/** The workbench's own files, and what each page may load. */
import path from 'node:path';
import { readdir, readFile } from 'node:fs/promises';
import { app, protocol } from 'electron';
import { workbenchHost, workbenchScheme } from '../config/constants';
import { appPageUrl, csp, desktopAppCsp, framePolicies, pageTypes } from '../config/pages';
export { framePolicies };

protocol.registerSchemesAsPrivileged([{ scheme: workbenchScheme, privileges: { standard: true, secure: true } }]);

export async function loadWorkbenchAssets() {
  const directory = path.resolve(app.getAppPath(), '../web/dist');
  const assets = await readdir(path.join(directory, 'assets'), { withFileTypes: true });
  const files = ['index.html', 'confirm.html', 'diagram.html', 'visual.html', 'app.html', 'pointer.html', ...assets.filter((file) => file.isFile()).map((file) => `assets/${file.name}`)];
  const allowed = new Map<string, { body: Uint8Array<ArrayBuffer>; type: string }>();
  await Promise.all(files.map(async (file) => {
    const type = pageTypes[path.extname(file)];
    if (type) allowed.set('/' + file, { body: Uint8Array.from(await readFile(path.join(directory, file))), type });
  }));
  protocol.handle(workbenchScheme, (request) => {
    const url = new URL(request.url);
    const app = appPageUrl.test(request.url);
    const asset = request.method === 'GET' && (app || url.host === workbenchHost) && !url.search && allowed.get(url.pathname);
    if (!asset) return new Response(null, { status: 404 });
    return new Response(asset.body, {
      headers: { 'Content-Type': asset.type, 'Content-Security-Policy': app ? desktopAppCsp : framePolicies[url.pathname] ?? csp, 'X-Content-Type-Options': 'nosniff', 'X-DNS-Prefetch-Control': 'off' },
    });
  });
}
