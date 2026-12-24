/** What each workbench page may load, in the desktop window and in a paired browser. */

// The Markdown parser is WebAssembly, which 'wasm-unsafe-eval' lets compile without allowing eval.
export const csp = "default-src 'none'; script-src 'self' 'wasm-unsafe-eval'; style-src 'self'; img-src 'self' data:; font-src 'self'; base-uri 'none'; frame-ancestors 'none'; frame-src 'self'; form-action 'none'";
/** Mermaid styles its drawing inline, so it has a page that may do that and can load nothing but its own scripts. */
const diagramCsp = "default-src 'none'; script-src 'self'; style-src 'unsafe-inline'; base-uri 'none'; frame-ancestors 'self'; form-action 'none'";
/** A page an agent drew: its scripts run, sandboxed to no origin, and it loads nothing. */
const visualCsp = "sandbox allow-scripts; default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src data: blob:; font-src data:; base-uri 'none'; frame-ancestors 'self'; form-action 'none'";
export const framePolicies: Record<string, string> = { '/diagram.html': diagramCsp, '/visual.html': visualCsp };
export const pageTypes: Record<string, string> = {
  '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml',
  '.png': 'image/png', '.woff2': 'font/woff2', '.webmanifest': 'application/manifest+json',
};
