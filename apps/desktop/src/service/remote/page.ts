/** The one page a phone sees in this step. It is served whole, so it asks the Mac for nothing else. */
import { createHash } from 'node:crypto';

const style = `:root{color-scheme:light dark}
body{margin:0;min-height:100vh;display:grid;place-content:center;justify-items:center;gap:16px;padding:32px;text-align:center;
font:14px/20px -apple-system,system-ui,sans-serif;background:light-dark(#fbfbfb,#0f0f0f);color:light-dark(#171717,#ededed)}
h1{margin:0;font-size:17px;line-height:24px}p{margin:0;max-width:32ch;color:light-dark(#5f5f5f,#a0a0a0)}`;

const script = `const show = (title, text) => { document.querySelector('h1').textContent = title; document.querySelector('p').textContent = text; };
const code = location.hash.slice(1);
history.replaceState(null, '', location.pathname);
// An app on a Home Screen cannot be opened by scanning a code, so it has to be added again.
const installed = navigator.standalone === true || matchMedia('(display-mode: standalone)').matches;
const expired = () => installed
  ? show('This app is no longer paired', 'Remove it from your Home Screen, pair again in the browser from your Mac, then add it again.')
  : show('This code no longer works', 'Choose Add device on your Mac and scan the new code.');
async function look() {
  let answer;
  try { answer = await fetch('/me'); } catch { return void setTimeout(look, 2000); }
  if (!answer.ok) return expired();
  const me = await answer.json();
  if (me.state === 'paired') return location.replace('/');
  show('Approve on your Mac', 'Choose Allow in Yokai on ' + me.host + '.');
  setTimeout(look, 2000);
}
async function claim() {
  const agent = navigator.userAgent;
  const device = /iPhone/.test(agent) ? 'iPhone' : /iPad/.test(agent) ? 'iPad' : /Android/.test(agent) ? 'Android' : 'Computer';
  const browser = /CriOS|Chrome/.test(agent) ? 'Chrome' : /FxiOS|Firefox/.test(agent) ? 'Firefox' : /Safari/.test(agent) ? 'Safari' : 'browser';
  await fetch('/pair', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ code, name: device + ', ' + browser }) }).catch(() => {});
  look();
}
if (code) claim(); else look();`;

const hashed = (text: string) => `'sha256-${createHash('sha256').update(text).digest('base64')}'`;
export const pagePolicy = `default-src 'none'; script-src ${hashed(script)}; style-src ${hashed(style)}; connect-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'`;
export const page = `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>Yokai</title><style>${style}</style></head><body><h1>Connecting</h1><p></p><script>${script}</script></body></html>`;
