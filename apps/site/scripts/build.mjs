// Builds the site into dist, as plain files for any static host: node scripts/build.mjs [--base /yokai/] [--release file.json]
import console from 'node:console';
import { readFile, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath, pathToFileURL, URL } from 'node:url';
import { parseArgs } from 'node:util';
import { build } from 'vite';
import { latestRelease, parseRelease } from '../src/release.ts';

const root = fileURLToPath(new URL('..', import.meta.url));
const { values } = parseArgs({ options: {
  base: { type: 'string', default: '/' }, out: { type: 'string', default: 'dist' },
  // GitHub's answer from a file, for a build without a network.
  release: { type: 'string' },
} });
const out = path.resolve(root, values.out);
const server = path.join(out, '.server');

const release = values.release ? parseRelease(JSON.parse(await readFile(values.release, 'utf8')))
  : await latestRelease().catch((error) => {
    console.warn(`Warning: the newest release could not be read, so the button leads to the releases page. ${error.message}`);
    return null;
  });
const shared = { root, base: values.base, logLevel: 'warn', define: { __RELEASE__: JSON.stringify(release) } };
// UI SDK marks its files 'use client', which means nothing in a bundle and is reported once for each.
const rolldownOptions = { onwarn: (warning, warn) => { if (warning.code !== 'MODULE_LEVEL_DIRECTIVE') warn(warning); } };
await build({ ...shared, build: { outDir: out, emptyOutDir: true, rolldownOptions } });
// Everything is bundled, since the output folder may be anywhere and find no packages of its own.
await build({ ...shared, ssr: { noExternal: true }, build: { outDir: server, ssr: 'src/render.tsx', copyPublicDir: false, rolldownOptions } });

const { render } = await import(pathToFileURL(path.join(server, 'render.js')).href);
const page = path.join(out, 'index.html');
const template = await readFile(page, 'utf8');
if (!template.includes('<!--page-->')) throw new Error('index.html has no place for the page.');
await writeFile(page, template.replace('<!--page-->', () => render()));
await rm(server, { recursive: true });
console.log(`Built ${release ? `for Yokai ${release.version}` : 'without a version'} in ${out}`);
