import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { access, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import { answer } from './answer.ts';

const script = fileURLToPath(new URL('../scripts/build.mjs', import.meta.url));

test('builds a page that can be read and downloaded from without its script', { timeout: 60_000 }, async (context) => {
  const folder = await mkdtemp(path.join(tmpdir(), 'yokai-site-'));
  context.after(() => rm(folder, { recursive: true, force: true }));
  const release = path.join(folder, 'release.json');
  const out = path.join(folder, 'dist');
  await writeFile(release, JSON.stringify(answer));
  await promisify(execFile)(process.execPath, [script, '--release', release, '--out', out, '--base', '/yokai/']);

  const page = await readFile(path.join(out, 'index.html'), 'utf8');
  assert.match(page, /<h1[^>]*>All your agents in one quiet window<\/h1>/);
  assert.ok(page.includes(`href="${answer.assets[0]!.browser_download_url}"`));
  assert.match(page, /Version 1\.2\.3, 163 MB\./);
  const files = [...page.matchAll(/(?:src|href|srcSet)="(\/[^"]*)"/gi)].map(([, address]) => address!);
  assert.ok(files.some((file) => file.endsWith('.webp')) && files.some((file) => file.endsWith('.css')) && files.some((file) => file.endsWith('.js')));
  for (const file of files) {
    assert.ok(file.startsWith('/yokai/'), `${file} is outside the base`);
    await access(path.join(out, file.slice('/yokai/'.length)));
  }
  await assert.rejects(access(path.join(out, '.server')));
});
