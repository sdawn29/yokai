/**
 * Builds dist/Yokai.app and a disk image of it at the repository root. Run it with `pnpm package`, which builds the code first.
 * `--version 0.1.1` names the version, which a release takes from its tag.
 * A signed copy also gets a ZIP, which is what an older Yokai updates itself from.
 * `--sign` signs with the Developer ID in the Keychain. `--notarize` signs, sends both to Apple and attaches its answer.
 */
import { execFileSync } from 'node:child_process';
import { chmodSync, cpSync, mkdirSync, mkdtempSync, readFileSync, renameSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import console from 'node:console';
import { tmpdir } from 'node:os';
import path from 'node:path';
import process from 'node:process';
import { parseArgs } from 'node:util';
import { packager } from '@electron/packager';

if (process.platform !== 'darwin') throw new Error('Yokai is packaged on a Mac.');
const desktop = path.resolve(import.meta.dirname, '..');
const root = path.resolve(desktop, '../..');
const out = path.join(root, 'dist');
const { version: unreleased, devDependencies } = JSON.parse(readFileSync(path.join(desktop, 'package.json'), 'utf8'));
const run = (file, ...args) => execFileSync(file, args, { cwd: root, stdio: ['ignore', 'ignore', 'inherit'] });
const { values: { version = unreleased, sign, notarize } } = parseArgs({ options: { version: { type: 'string' }, sign: { type: 'boolean' }, notarize: { type: 'boolean' } } });
const signed = sign || notarize;
const { YOKAI_NOTARY_KEY, YOKAI_NOTARY_KEY_ID, YOKAI_NOTARY_ISSUER } = process.env;
/** An App Store Connect API key where there is no one to sign in, or what `xcrun notarytool store-credentials yokai-notary` saved. */
const credentials = YOKAI_NOTARY_KEY
  ? ['--key', YOKAI_NOTARY_KEY, '--key-id', YOKAI_NOTARY_KEY_ID ?? '', '--issuer', YOKAI_NOTARY_ISSUER ?? '']
  : ['--keychain-profile', 'yokai-notary'];
// Asked first, so that a missing sign-in is not found out after the build.
if (notarize) run('/usr/bin/xcrun', 'notarytool', 'history', ...credentials);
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

/** Has Apple check a file, and attaches the ticket to `target` so that it opens with no network. */
function approve(file, target) {
  const answer = execFileSync('/usr/bin/xcrun', ['notarytool', 'submit', file, ...credentials, '--wait', '--output-format', 'json'],
    { encoding: 'utf8', stdio: ['ignore', 'pipe', 'inherit'] });
  const { id, status } = JSON.parse(answer);
  console.log(`${path.basename(file)}: ${status} (${id})`);
  if (status !== 'Accepted') throw new Error(`Apple did not accept it. See: xcrun notarytool log ${id} --keychain-profile yokai-notary`);
  run('/usr/bin/xcrun', 'stapler', 'staple', target);
}

try {
  // The app with its packages as plain folders, holding no link back to this checkout.
  const app = path.join(work, 'app');
  run('pnpm', '--filter', '@yokai/desktop', 'deploy', '--prod', '--legacy', '--config.node-linker=hoisted', app);
  // Deploying takes node-pty from pnpm's store again, where its helper may not be executable, and then no terminal opens.
  run(process.execPath, path.join(app, 'scripts/fix-pty.mjs'));

  // Read from here by the background service, which has no Electron to ask.
  const manifest = path.join(app, 'package.json');
  writeFileSync(manifest, JSON.stringify({ ...JSON.parse(readFileSync(manifest, 'utf8')), version }, null, 2));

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
    extendInfo: {
      NSLocalNetworkUsageDescription: 'Yokai connects to other Macs and phones you pair with it.',
      NSAppleEventsUsageDescription: 'A command in Yokai’s terminal, or run by an agent, wants to control another app.',
    },
    // The helpers keep Electron's own entitlements. The rest would get camera, location and more, which Yokai never uses.
    ...(signed && { osxSign: { continueOnError: false, optionsForFile: (file) => file.includes(' Helper')
      ? {} : { entitlements: path.join(desktop, 'scripts/entitlements.plist') } } }),
  });

  const made = path.join(folder, 'Yokai.app');
  // Apple silicon runs nothing unsigned. This says nothing of who made it, so macOS blocks a downloaded copy.
  if (!signed) run('/usr/bin/codesign', '--force', '--deep', '--sign', '-', made);
  run('/usr/bin/codesign', '--verify', '--deep', '--strict', made);

  if (notarize) {
    const zip = path.join(work, 'Yokai.zip');
    run('/usr/bin/ditto', '-c', '-k', '--keepParent', made, zip);
    approve(zip, made);
  }

  mkdirSync(out, { recursive: true });
  const image = path.join(out, `Yokai-${version}-${process.arch}.dmg`);
  const disk = path.join(work, 'disk');
  mkdirSync(disk);
  renameSync(made, path.join(disk, 'Yokai.app'));
  symlinkSync('/Applications', path.join(disk, 'Applications'));
  run('/usr/bin/hdiutil', 'create', '-volname', 'Yokai', '-srcfolder', disk, '-fs', 'APFS', '-format', 'ULFO', '-ov', image);
  if (signed) run('/usr/bin/codesign', '--sign', 'Developer ID Application', '--timestamp', image);
  if (notarize) approve(image, image);
  const kept = path.join(out, 'Yokai.app');
  rmSync(kept, { recursive: true, force: true });
  run('/usr/bin/ditto', path.join(disk, 'Yokai.app'), kept);
  console.log(`${kept}\n${image}`);
  if (signed) {
    // Named as `readRelease` in src/main/app-updates.ts looks for it. macOS's updater opens no disk image.
    const zip = path.join(out, `Yokai-${version}-${process.arch}.zip`);
    rmSync(zip, { force: true });
    run('/usr/bin/ditto', '-c', '-k', '--keepParent', kept, zip);
    console.log(zip);
  }
} finally {
  rmSync(work, { recursive: true, force: true });
}
