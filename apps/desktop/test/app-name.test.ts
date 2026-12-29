import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { cpSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { homedir, tmpdir } from 'node:os';
import path from 'node:path';
import test from 'node:test';

test('Yokai Nightly shares no name, folder or port with Yokai', t => {
  const root = mkdtempSync(path.join(tmpdir(), 'yokai-app-name-'));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  // As the app holds them: package.json at the root, and the compiled code below it.
  for (const folder of ['shared', 'config']) cpSync(path.join(__dirname, '../src', folder), path.join(root, 'dist/compiled/src', folder), { recursive: true });
  const env = Object.fromEntries(Object.entries(process.env).filter(([name]) => !name.startsWith('YOKAI_')));
  const names = (version: string) => {
    writeFileSync(path.join(root, 'package.json'), JSON.stringify({ version }));
    return JSON.parse(execFileSync(process.execPath, ['-e', `
      const src = ${JSON.stringify(path.join(root, 'dist/compiled/src'))};
      const { appName, appId } = require(src + '/shared/app-name.js');
      console.log(JSON.stringify([appName, appId, require(src + '/shared/profile.js').profileFolder(), require(src + '/config/constants.js').remoteConfig.port]));
    `], { encoding: 'utf8', env })) as unknown[];
  };
  const data = path.join(homedir(), 'Library', 'Application Support');
  assert.deepEqual(names('0.1.0'), ['Yokai', 'yokai', path.join(data, 'Yokai'), 47821]);
  assert.deepEqual(names('0.1.1-nightly.202612300230'), ['Yokai Nightly', 'yokai-nightly', path.join(data, 'Yokai Nightly'), 47822]);
});
