import assert from 'node:assert/strict';
import { mkdtemp, readFile, realpath, rm, stat, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { FolderTrust } from '../src/projects/folder-trust';
import { createThreadFolder, isThreadFolder, removeThreadFolder } from '../src/projects/thread-folders';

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

test('a thread with no project gets a folder that needs no trust, and is removed only while empty', async (context) => {
  const directory = await mkdtemp(path.join(tmpdir(), 'yokai-threads-'));
  const before = process.env.YOKAI_THREADS;
  process.env.YOKAI_THREADS = path.join(directory, 'threads');
  context.after(async () => {
    if (before === undefined) delete process.env.YOKAI_THREADS;
    else process.env.YOKAI_THREADS = before;
    await rm(directory, { recursive: true, force: true });
  });
  const [used, empty] = [await createThreadFolder(), await createThreadFolder()];
  assert.notEqual(used, empty);
  assert.equal(path.dirname(used), await realpath(process.env.YOKAI_THREADS));

  const trust = new FolderTrust(path.join(directory, 'trusted-folders.json'));
  trust.isOwn = isThreadFolder;
  // Only the folders themselves: not their parent, and nothing made inside one.
  assert.deepEqual(trust.untrusted([used, path.dirname(used), path.join(used, 'sub'), directory]), [path.dirname(used), path.join(used, 'sub'), directory]);

  await writeFile(path.join(used, 'notes.md'), 'kept');
  await Promise.all([used, empty, directory].map(removeThreadFolder));
  assert.equal(await readFile(path.join(used, 'notes.md'), 'utf8'), 'kept');
  await assert.rejects(stat(empty), { code: 'ENOENT' });
  assert.ok(await stat(directory));
});
