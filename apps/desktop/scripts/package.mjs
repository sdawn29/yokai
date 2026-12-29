/** Builds dist/Yokai.app and a disk image of it at the repository root. Run it with `pnpm package`, which builds the code first. */
import { execFileSync } from 'node:child_process';
import { chmodSync, cpSync, mkdirSync, mkdtempSync, readFileSync, renameSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import console from 'node:console';
import { tmpdir } from 'node:os';
import path from 'node:path';
import process from 'node:process';
import { packager } from '@electron/packager';

if (process.platform !== 'darwin') throw new Error('Yokai is packaged on a Mac.');
const desktop = path.resolve(import.meta.dirname, '..');
const root = path.resolve(desktop, '../..');
const out = path.join(root, 'dist');
const { version, devDependencies } = JSON.parse(readFileSync(path.join(desktop, 'package.json'), 'utf8'));
const run = (file, ...args) => execFileSync(file, args, { cwd: root, stdio: ['ignore', 'ignore', 'inherit'] });
const work = mkdtempSync(path.join(tmpdir(), 'yokai-package-'));

/** What the app does not read: sources, types, other systems' binaries and package documentation. */
const left = [
  /^\/(src|test|scripts|tsconfig\.json|vite\.preload\.config\.mts|pnpm-lock\.yaml|pnpm-workspace\.yaml)(\/|$)/,
  /^\/dist\/(?!compiled(\/|$))/, /^\/dist\/compiled\/(?!src(\/|$))/,
  /\.(map|d\.[cm]?ts|tsbuildinfo)$/,
  /^\/node_modules\/\./, /^\/node_modules\/@yokai\/workbench-contract\/src(\/|$)/, /^\/node_modules\/@anthropic-ai\/sdk\/src(\/|$)/,
  /^\/node_modules\/node-pty\/(deps|scripts|src|third_party|binding\.gyp|node-addon-api)(\/|$)/,
  new RegExp(`^/node_modules/node-pty/prebuilds/(?!darwin-${process.arch}(/|$))[^/]+`),
];

try {
  // The app with its packages as plain folders, holding no link back to this checkout.
  const app = path.join(work, 'app');
  run('pnpm', '--filter', '@yokai/desktop', 'deploy', '--prod', '--legacy', '--config.node-linker=hoisted', app);

  // Beside it, where the source folder has them too.
  const web = path.join(work, 'web');
  cpSync(path.join(root, 'apps/web/dist'), path.join(web, 'dist'), { recursive: true });
  const docs = path.join(work, 'docs');
  for (const name of ['README.md', 'user', 'internals', 'operations']) cpSync(path.join(root, 'docs', name), path.join(docs, name), { recursive: true });
  const bin = path.join(work, 'bin');
  mkdirSync(bin);
  writeFileSync(path.join(bin, 'yokai'), `#!/bin/sh
# Yokai's own program, run as Node. Follows a link to this file.
contents="$(dirname "$(dirname "$(dirname "$(readlink -f "$0")")")")"
ELECTRON_RUN_AS_NODE=1 exec "$contents/MacOS/Yokai" "$contents/Resources/app/dist/compiled/src/cli/yokai.js" "$@"
`);
  chmodSync(path.join(bin, 'yokai'), 0o755);

  const icons = path.join(work, 'yokai.iconset');
  mkdirSync(icons);
  for (const size of [16, 32, 128, 256, 512]) {
    for (const scale of [1, 2]) {
      const pixels = String(size * scale);
      run('/usr/bin/sips', '-z', pixels, pixels, path.join(desktop, 'assets/yokai.png'), '--out', path.join(icons, `icon_${size}x${size}${scale === 2 ? '@2x' : ''}.png`));
    }
  }
  const icon = path.join(work, 'yokai.icns');
  run('/usr/bin/iconutil', '-c', 'icns', '-o', icon, icons);

  const [folder] = await packager({
    dir: app, out: path.join(work, 'out'), name: 'Yokai', platform: 'darwin', arch: process.arch, quiet: true,
    electronVersion: devDependencies.electron, appVersion: version, buildVersion: version,
    appBundleId: 'com.yokai.app', appCategoryType: 'public.app-category.developer-tools', icon,
    // Already only what production needs. Kept as files: the service and the native modules run from them.
    prune: false, asar: false,
    ignore: (file) => left.some((pattern) => pattern.test(file)),
    extraResource: [web, docs, bin],
    extendInfo: { NSLocalNetworkUsageDescription: 'Yokai connects to other Macs and phones you pair with it.' },
  });

  const made = path.join(folder, 'Yokai.app');
  // Apple silicon runs nothing unsigned. This says nothing of who made it, so macOS still asks before a downloaded copy opens.
  run('/usr/bin/codesign', '--force', '--deep', '--sign', '-', made);
  run('/usr/bin/codesign', '--verify', '--deep', '--strict', made);

  mkdirSync(out, { recursive: true });
  const image = path.join(out, `Yokai-${version}-${process.arch}.dmg`);
  const disk = path.join(work, 'disk');
  mkdirSync(disk);
  renameSync(made, path.join(disk, 'Yokai.app'));
  symlinkSync('/Applications', path.join(disk, 'Applications'));
  run('/usr/bin/hdiutil', 'create', '-volname', 'Yokai', '-srcfolder', disk, '-fs', 'APFS', '-format', 'ULFO', '-ov', image);
  const kept = path.join(out, 'Yokai.app');
  rmSync(kept, { recursive: true, force: true });
  run('/usr/bin/ditto', path.join(disk, 'Yokai.app'), kept);
  console.log(`${kept}\n${image}`);
} finally {
  rmSync(work, { recursive: true, force: true });
}
