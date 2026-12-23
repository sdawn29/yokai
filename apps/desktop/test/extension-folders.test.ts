import assert from 'node:assert/strict';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { scanFolder } from '../src/extension/discovery';
import { FolderStore } from '../src/extension/folder-store';

test('a folder lists the extensions in its subfolders and counts the ones it cannot read', async (context) => {
  const root = await mkdtemp(path.join(tmpdir(), 'yokai-folders-'));
  context.after(() => rm(root, { recursive: true, force: true }));
  const make = async (name: string, manifest: string) => {
    await mkdir(path.join(root, name));
    await writeFile(path.join(root, name, 'yokai.json'), manifest);
    await writeFile(path.join(root, name, 'entry.cjs'), '');
  };
  const manifest = (id: string) => JSON.stringify({ sdkVersion: 1, id, name: id, version: '1.0.0', main: 'entry.cjs',
    description: 'One line', icon: 'github', contributes: { commands: [], views: [], tools: [] } });
  await make('one', manifest('fixture.one'));
  await make('broken', '{');
  await mkdir(path.join(root, 'plain'));

  const listed = await scanFolder(root);
  assert.deepEqual(listed.candidates.map(({ manifest }) => manifest.id), ['fixture.one']);
  assert.equal(listed.unreadable, 1);
  // A folder that is itself an extension lists only itself.
  assert.equal((await scanFolder(path.join(root, 'one'))).candidates.length, 1);
  assert.deepEqual(await scanFolder(path.join(root, 'gone')), { candidates: [], unreadable: 0 });

  const store = new FolderStore(path.join(root, 'folders.json'));
  await Promise.all([store.add(root), store.add(root)]);
  assert.deepEqual(await store.load(), [root]);
  await store.remove(root);
  assert.deepEqual(await store.load(), []);
});
