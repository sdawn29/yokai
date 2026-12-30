// Builds a mockup into one self-contained page: node mocks/build.mjs <folder>
import { build } from 'vite';
import tailwind from '@tailwindcss/vite';
import { readFile, writeFile, mkdir } from 'node:fs/promises';
import process from 'node:process';
import { Buffer } from 'node:buffer';
import { fileURLToPath, URL } from 'node:url';

const name = process.argv[2];
const root = fileURLToPath(new URL(`${name}/`, import.meta.url));
// The whole Solar set is about 14 MB, so a page carries only the glyphs the icon module names.
const icons = await readFile(new URL('../src/icons.tsx', import.meta.url), 'utf8');
const used = new Set([...icons.matchAll(/solarIcon\('([^']+)'\)/g)].map(([, name]) => `${name}-linear`));
const trimSolar = {
  name: 'trim-solar', enforce: 'pre',
  transform(code, id) {
    if (!id.endsWith('@iconify-json/solar/icons.json')) return;
    const set = JSON.parse(code);
    return JSON.stringify({ ...set, icons: Object.fromEntries(Object.entries(set.icons).filter(([name]) => used.has(name))) });
  },
};
const { output } = await build({
  root, logLevel: 'error', configFile: false, plugins: [trimSolar, tailwind()],
  define: { 'process.env.NODE_ENV': '"production"' },
  build: { write: false, assetsInlineLimit: 1e8, cssCodeSplit: false, modulePreload: false },
});
// Images the script and stylesheet point at are embedded, so the page works as a single file.
const embed = (text) => output.filter((file) => file.fileName.endsWith('.svg')).reduce((text, file) => text.replaceAll(`/${file.fileName}`,
  `data:image/svg+xml;base64,${Buffer.from(file.source).toString('base64')}`), text);
const code = embed(output.find((file) => file.type === 'chunk').code).replaceAll('</script', '<\\/script');
const css = embed(output.find((file) => file.fileName.endsWith('.css')).source);
const target = new URL('../../../docs/mocks/', import.meta.url);
await mkdir(target, { recursive: true });
await writeFile(new URL(`${name}.html`, target), `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>Yokai ${name} mockup</title><style>${css}</style></head><body><div id="root"></div><script type="module">${code}</script></body></html>`);
