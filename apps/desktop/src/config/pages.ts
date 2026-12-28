/** What each workbench page may load, in the desktop window and in a paired browser. */

// The Markdown parser is WebAssembly, which 'wasm-unsafe-eval' lets compile without allowing eval.
export const csp = "default-src 'none'; script-src 'self' 'wasm-unsafe-eval'; style-src 'self'; img-src 'self' data:; font-src 'self'; base-uri 'none'; frame-ancestors 'none'; frame-src 'self' yokai:; form-action 'none'";
/** Mermaid styles its drawing inline, so it has a page that may do that and can load nothing but its own scripts. */
const diagramCsp = "default-src 'none'; script-src 'self'; style-src 'unsafe-inline'; base-uri 'none'; frame-ancestors 'self'; form-action 'none'";
/** A page an agent drew: its scripts run, sandboxed to no origin, and it loads nothing. */
const visualCsp = "sandbox allow-scripts; default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src data: blob:; font-src data:; base-uri 'none'; frame-ancestors 'self'; form-action 'none'";
/**
 * The page of an MCP server's app. This is the most it may do: the page it is written into allows only the domains
 * its server declared. In the desktop app it has an origin of its server's own, apart from the workbench, which its
 * module workers need. A paired browser has no second origin to give it, so there it has none.
 */
const appCsp = "sandbox allow-scripts; default-src 'none'; script-src 'unsafe-inline' 'unsafe-eval' blob: https:; style-src 'unsafe-inline' https:; img-src data: blob: https:; font-src data: https:; media-src data: blob: https:; connect-src data: blob: https: wss:; worker-src blob: https:; base-uri 'none'; frame-ancestors 'self' yokai://workbench; form-action 'none'";
export const framePolicies: Record<string, string> = { '/diagram.html': diagramCsp, '/visual.html': visualCsp, '/app.html': appCsp };
export const desktopAppCsp = appCsp.replace('sandbox allow-scripts;', 'sandbox allow-scripts allow-same-origin;');
/** Where the desktop window draws an app: one host for each server. Only the app's page is served there. */
export const appPageUrl = /^yokai:\/\/[a-f0-9]{16}\.app\/app\.html$/;
export const pageTypes: Record<string, string> = {
  '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml',
  '.png': 'image/png', '.woff2': 'font/woff2', '.webmanifest': 'application/manifest+json',
};
