import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { chmod, mkdir, mkdtemp, readdir, readFile, realpath, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import type { TestContext } from 'node:test';
import type { AppUpdate } from '@yokai/workbench-contract';
import { appUpdateSchema } from '@yokai/workbench-contract';
import { appUpdateConfig } from '../src/config/constants';
import { AppUpdates, readNotes, readRelease } from '../src/main/app-updates';
import type { Package, UpdateOptions } from '../src/main/app-updates';

const zip = Buffer.alloc(200_000, 'yokai');
const digest = createHash('sha256').update(zip).digest('hex');
const zipUrl = (version: string) => `${appUpdateConfig.repository}/releases/download/v${version}/Yokai-${version}-arm64.zip`;
const answer = (version = '0.2.0', asset: object = {}) => ({
  tag_name: `v${version}`, body: '- Update from inside the app',
  assets: [{ name: `Yokai-${version}-arm64.dmg`, size: 1, browser_download_url: 'https://example.com', digest: null },
    { name: `Yokai-${version}-arm64.zip`, size: zip.length, browser_download_url: zipUrl(version), digest: `sha256:${digest}`, ...asset }],
});

/** Updates with a made-up GitHub and installer. `latest` and `download` answer the two requests. */
async function setup(context: TestContext, options: {
  latest?: () => Response | Promise<Response>; download?: (signal: AbortSignal) => Response; version?: string; bundle?: string; prepare?: UpdateOptions['prepare'];
} = {}) {
  const root = await realpath(await mkdtemp(path.join(tmpdir(), 'yokai-updates-')));
  const bundle = options.bundle ?? path.join(root, 'Applications', 'Yokai.app');
  if (!options.bundle) await mkdir(bundle, { recursive: true });
  const seen: AppUpdate[] = [];
  const requests: string[] = [];
  const pages: string[] = [];
  const prepared: { update: Package; content: Buffer }[] = [];
  let restarts = 0;
  const updates = new AppUpdates({
    version: () => options.version ?? '0.1.1', arch: 'arm64', bundle: () => bundle, folder: path.join(root, 'updates'), log: () => {},
    request: async (url, init) => {
      requests.push(String(url));
      if (url === appUpdateConfig.latest) return options.latest ? options.latest() : Response.json(answer());
      return options.download ? options.download(init!.signal!) : new Response(zip);
    },
    prepare: options.prepare ?? (async (update) => { prepared.push({ update, content: await readFile(update.file) }); }),
    restart: async () => { restarts += 1; },
    openPage: async (url) => { pages.push(url); },
    changed: (update) => { seen.push(appUpdateSchema.parse(update)); },
  });
  context.after(async () => { await updates.dispose(); await rm(root, { recursive: true, force: true }); });
  const settled = async () => { while (['downloading', 'preparing'].includes(updates.state().step)) await new Promise((resolve) => setTimeout(resolve, 5)); };
  return { updates, root, bundle, seen, requests, pages, prepared, settled, restarts: () => restarts };
}

test('an update is found, downloaded only when asked, checked and handed over', async (context) => {
  const { updates, root, seen, requests, prepared, settled, restarts } = await setup(context);
  const checked = await updates.call('checkAppUpdate', undefined);
  assert.ok(checked.ok);
  assert.deepEqual(updates.state().release, { version: '0.2.0', notes: '- Update from inside the app', bytes: zip.length });
  assert.deepEqual(requests, [appUpdateConfig.latest]);
  assert.equal((await updates.call('restartToUpdate', undefined)).ok, false);

  assert.ok((await updates.call('startAppUpdate', undefined)).ok);
  assert.equal(updates.state().step, 'downloading');
  const again = await updates.call('startAppUpdate', undefined);
  assert.equal(!again.ok && again.error.code, 'BUSY');
  await settled();
  assert.equal(updates.state().step, 'ready');
  assert.equal(prepared.length, 1);
  assert.deepEqual(prepared[0]!.content, zip);
  assert.equal(prepared[0]!.update.sha256, digest);
  assert.ok(seen.some(({ step, received }) => step === 'downloading' && received! > 0));
  assert.deepEqual(seen.map(({ step }) => step).filter((step, index, all) => step !== all[index - 1]), ['checking', 'idle', 'downloading', 'preparing', 'ready']);
  assert.equal((await readdir(root)).includes('updates'), false, 'the download is deleted');
  assert.equal(restarts(), 0, 'nothing restarts by itself');
  assert.ok((await updates.call('restartToUpdate', undefined)).ok);
  assert.equal(restarts(), 1);
});

test('no update is offered for the same or an older release', async (context) => {
  for (const version of ['0.1.1', '0.1.0']) {
    const { updates } = await setup(context, { latest: () => Response.json(answer(version)) });
    await updates.check();
    assert.equal(updates.state().release, undefined);
    assert.ok(updates.state().checkedAt);
    assert.equal((await updates.call('startAppUpdate', undefined)).ok, false);
  }
});

test('a failed check says why and keeps what was known', async (context) => {
  let latest: () => Response = () => Response.json(answer());
  const { updates } = await setup(context, { latest: () => latest() });
  await updates.check();
  for (const [next, expected] of [
    [() => { throw new TypeError('fetch failed'); }, /could not reach GitHub/],
    [() => new Response('', { status: 403 }), /limiting requests/],
    [() => new Response('', { status: 500 }), /error \(500\)/],
    [() => new Response('<html>'), /could not be read/],
    [() => Response.json({ ...answer(), tag_name: 'v0.2.0-beta' }), /could not be read/],
    [() => new Response(new Uint8Array(appUpdateConfig.answerBytes + 1)), /too large/],
  ] as const) {
    latest = next;
    await updates.check();
    const { step, failure, release } = updates.state();
    assert.equal(step, 'idle');
    assert.equal(failure?.during, 'check');
    assert.match(failure!.message, expected);
    assert.equal(release?.version, '0.2.0');
  }
  latest = () => Response.json(answer());
  await updates.check();
  assert.equal(updates.state().failure, undefined);
});

test('a download that is not what was published is thrown away', async (context) => {
  const other = Buffer.from(zip);
  other[0] = 0;
  for (const [body, expected] of [[other, /not the file that was published/], [zip.subarray(1), /stopped before/], [Buffer.concat([zip, zip]), /stopped before/]] as const) {
    const { updates, root, prepared, settled } = await setup(context, { download: () => new Response(new Uint8Array(body)) });
    await updates.check();
    updates.start();
    await settled();
    assert.equal(updates.state().step, 'idle');
    assert.equal(updates.state().failure?.during, 'update');
    assert.match(updates.state().failure!.message, expected);
    assert.equal(prepared.length, 0);
    assert.equal((await readdir(root)).includes('updates'), false);
  }
});

test('an update the installer refuses fails, and can be tried again', async (context) => {
  let refuse = true;
  const { updates, settled } = await setup(context, { prepare: async () => { if (refuse) throw new Error('not signed'); } });
  await updates.check();
  updates.start();
  await settled();
  assert.equal(updates.state().failure?.during, 'update');
  refuse = false;
  updates.start();
  await settled();
  assert.equal(updates.state().step, 'ready');
  assert.equal(updates.state().failure, undefined);
});

test('a download can be cancelled, and ends with Yokai', async (context) => {
  const endless = (signal: AbortSignal) => new Response(new ReadableStream({
    start(controller) {
      controller.enqueue(new Uint8Array(1000));
      signal.addEventListener('abort', () => controller.error(signal.reason));
    },
  }));
  const { updates, root } = await setup(context, { download: endless });
  await updates.check();
  updates.start();
  assert.ok((await updates.call('cancelAppUpdate', undefined)).ok);
  const { step, failure, release, received } = updates.state();
  assert.deepEqual({ step, failure, received, version: release?.version }, { step: 'idle', failure: undefined, received: undefined, version: '0.2.0' });
  updates.start();
  await updates.dispose();
  assert.equal((await readdir(root)).includes('updates'), false);
});

test('a copy that cannot be replaced offers the page instead', async (context) => {
  const page = `${appUpdateConfig.repository}/releases/tag/v0.2.0`;
  for (const bundle of ['/Volumes/Yokai/Yokai.app', '/private/var/folders/x/AppTranslocation/1/d/Yokai.app']) {
    const { updates, pages } = await setup(context, { bundle });
    await updates.check();
    assert.equal(updates.state().release?.manual, 'place');
    assert.equal((await updates.call('startAppUpdate', undefined)).ok, false);
    await updates.call('openReleasePage', undefined);
    assert.deepEqual(pages, [page]);
  }
  const locked = await setup(context);
  await chmod(path.dirname(locked.bundle), 0o500);
  await locked.updates.check();
  await chmod(path.dirname(locked.bundle), 0o700);
  assert.equal(locked.updates.state().release?.manual, 'access');
});

test('only a ZIP from this repository with a checksum is installed', () => {
  assert.ok(readRelease(answer(), 'arm64').download);
  assert.equal(readRelease(answer(), 'x64').download, undefined);
  assert.equal(readRelease(answer('0.2.0', { digest: null }), 'arm64').download, undefined);
  assert.equal(readRelease(answer('0.2.0', { browser_download_url: 'https://example.com/Yokai-0.2.0-arm64.zip' }), 'arm64').download, undefined);
});

test('a copy built from source never asks GitHub', async (context) => {
  const { updates, requests } = await setup(context, { version: appUpdateConfig.unreleased });
  updates.automatic(true);
  await updates.check();
  assert.deepEqual(updates.state(), { version: '0.0.0', step: 'unsupported' });
  assert.deepEqual(requests, []);
});

test('automatic checks start once and can be turned off', async (context) => {
  const { updates, requests } = await setup(context);
  updates.automatic(false);
  assert.equal(requests.length, 0);
  updates.automatic(true);
  updates.automatic(true);
  await updates.check();
  assert.equal(requests.length, 1);
  updates.automatic(false);
  updates.automatic(true);
  await updates.check();
  assert.equal(requests.length, 2);
});

test('an update request takes no arguments', async (context) => {
  const { updates } = await setup(context);
  const reply = await updates.call('checkAppUpdate', { url: 'https://example.com' });
  assert.equal(!reply.ok && reply.error.code, 'INVALID_REQUEST');
});

test('notes leave out what the release page adds', () => {
  assert.equal(readNotes('Signed and notarized. SHA-256 of the disk image: `abc`\r\n\r\n## What\'s Changed\r\n* feat: merge requests by @someone in https://github.com/sdawn29/yokai/pull/10\r\n\r\n**Full Changelog**: https://github.com/x'),
    '* feat: merge requests');
});
