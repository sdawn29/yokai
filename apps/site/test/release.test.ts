import assert from 'node:assert/strict';
import { test } from 'node:test';
import { latestRelease, parseRelease } from '../src/release.ts';
import { answer } from './answer.ts';

test('reads the version, size and link of the disk image', () => {
  assert.deepEqual(parseRelease(answer), {
    version: '1.2.3', megabytes: 163, url: 'https://github.com/sdawn29/yokai/releases/download/v1.2.3/Yokai-1.2.3-arm64.dmg',
  });
});

test('refuses a release without the disk image, or with a link to another place', () => {
  assert.throws(() => parseRelease({ ...answer, assets: [] }), /no disk image/);
  assert.throws(() => parseRelease({ ...answer, assets: [{ ...answer.assets[0], browser_download_url: 'https://example.com/Yokai-1.2.3-arm64.dmg' }] }));
  assert.throws(() => parseRelease({ message: 'Not Found' }));
});

test('reports an answer that is not a release', async () => {
  await assert.rejects(latestRelease(async () => new Response('', { status: 403 })), /GitHub answered 403/);
  assert.equal((await latestRelease(async () => Response.json(answer))).version, '1.2.3');
});
