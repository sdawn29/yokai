// Builds a mockup into one self-contained page: node mocks/build.mjs <folder>
import { build } from 'vite';
import tailwind from '@tailwindcss/vite';
import { writeFile, mkdir } from 'node:fs/promises';
import process from 'node:process';
import { fileURLToPath, URL } from 'node:url';

const name = process.argv[2];
const root = fileURLToPath(new URL(`${name}/`, import.meta.url));
const { output } = await build({
  root, logLevel: 'warn', configFile: false, plugins: [tailwind()],
  define: { 'process.env.NODE_ENV': '"production"' },
  build: { write: false, assetsInlineLimit: 1e8, cssCodeSplit: false, modulePreload: false },
});
const code = output.find((file) => file.type === 'chunk').code.replaceAll('</script', '<\\/script');
const css = output.find((file) => file.fileName.endsWith('.css')).source;
const target = new URL('../../../docs/mocks/', import.meta.url);
await mkdir(target, { recursive: true });
await writeFile(new URL(`${name}.html`, target), `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>Yokai ${name} mockup</title><style>${css}</style></head><body><div id="root"></div><script type="module">${code}</script></body></html>`);
