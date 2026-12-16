import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm, stat, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { FolderTrust } from '../src/projects/folder-trust';

test('trusted folders are remembered by their exact path, and an unreadable list trusts nothing', async (context) => {
  const directory = await mkdtemp(path.join(tmpdir(), 'yokai-trust-'));
  context.after(() => rm(directory, { recursive: true, force: true }));
  const filename = path.join(directory, 'trusted-folders.json');
  const trust = new FolderTrust(filename);
  await trust.load();
  assert.deepEqual(trust.untrusted(['/work/api']), ['/work/api']);

  await Promise.all([trust.trust(['/work/api']), trust.trust(['/work/web'])]);
  // Neither a parent nor a folder inside a trusted one comes with it.
  assert.deepEqual(trust.untrusted(['/work/api', '/work/web', '/work', '/work/api/sub']), ['/work', '/work/api/sub']);
  assert.equal((await stat(filename)).mode & 0o777, 0o600);
  assert.deepEqual(JSON.parse(await readFile(filename, 'utf8')), { version: 1, folders: ['/work/api', '/work/web'] });

  const reopened = new FolderTrust(filename);
  await reopened.load();
  assert.deepEqual(reopened.untrusted(['/work/api', '/work/web']), []);

  await writeFile(filename, 'not json');
  await reopened.load();
  assert.deepEqual(reopened.untrusted(['/work/api']), ['/work/api']);
});
