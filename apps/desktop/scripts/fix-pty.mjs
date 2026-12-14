// node-pty 1.1.0 ships its macOS helper without the execute bit, so no shell can start.
import { chmodSync, existsSync } from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';

const root = path.dirname(createRequire(import.meta.url).resolve('node-pty/package.json'));
for (const arch of ['arm64', 'x64']) {
  const helper = path.join(root, 'prebuilds', `darwin-${arch}`, 'spawn-helper');
  if (existsSync(helper)) chmodSync(helper, 0o755);
}
