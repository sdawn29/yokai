import { access, chmod, mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { RemoteAccess } from '../../src/service/remote/access';
import { launchWorkbench, memoryKeychain } from './workbench';

test('another Mac is paired from Settings by its link, and removed', { timeout: 40_000 }, async (context) => {
  const folder = await mkdtemp(path.join(tmpdir(), 'yokai-other-mac-'));
  const other = new RemoteAccess({ folder, hostName: async () => 'localhost', port: 0, bind: '127.0.0.1' });
  await other.setEnabled(true);
  context.after(async () => { await other.close(); await rm(folder, { recursive: true, force: true }); });
  let allow!: (value: boolean) => void;
  const { machineLink } = await other.startPairing(() => new Promise((resolve) => { allow = resolve; }));

  const marker = path.join(folder, 'stub-used');
  const { page } = await launchWorkbench(context, false, false, { service: memoryKeychain(marker) });
  const shot = async (name: string) => {
    if (process.env.YOKAI_SCREENSHOTS) await page.screenshot({ path: path.join(process.env.YOKAI_SCREENSHOTS, name + '.png') });
  };
  const button = (name: string) => page.getByRole('button', { name, exact: true });
  await page.getByRole('link', { name: 'Settings', exact: true }).click();
  await page.getByRole('navigation', { name: 'Settings pages' }).getByRole('link', { name: 'Devices' }).click();
  await button('Add machine').click();
  await page.getByRole('textbox', { name: 'Pairing link' }).fill(machineLink);
  await page.getByRole('textbox', { name: 'Name' }).fill('mac-mini');
  await shot('machine-add');
  await button('Pair').click();
  const waiting = page.getByRole('dialog', { name: 'Approve on mac-mini' });
  await waiting.waitFor();
  await shot('machine-waiting');
  allow(true);
  await waiting.waitFor({ state: 'hidden' });
  await page.getByText('Connected', { exact: true }).waitFor();
  await access(marker);
  await shot('machine-paired');
  await button('Remove mac-mini').click();
  await button('Remove').click();
  await page.getByText('No other Macs yet.').waitFor();
});

test('setting up over SSH shows how far it is, and why it stopped', { timeout: 60_000 }, async (context) => {
  const folder = await mkdtemp(path.join(tmpdir(), 'yokai-ssh-setup-'));
  context.after(() => rm(folder, { recursive: true, force: true }));
  const go = path.join(folder, 'go');
  const { page } = await launchWorkbench(context, false, false, {
    // A stand-in `ssh`: nothing leaves this Mac. Its build waits to be told to fail.
    prepareProfile: async (profile) => {
      await mkdir(path.join(profile, 'tools'), { recursive: true });
      await writeFile(path.join(profile, 'tools', 'ssh'), `#!/bin/sh
for last; do :; done
case "$last" in
  *yokai-check*) echo 'yokai-check Darwin v24.14.1 12.9.1' ;;
  *"tar -xzf"*) cat > /dev/null ;;
  *) while [ ! -f '${go}' ]; do sleep 0.1; done; echo 'ERR_PNPM_OUTDATED_LOCKFILE' >&2; exit 1 ;;
esac
`);
      await chmod(path.join(profile, 'tools', 'ssh'), 0o700);
    },
  });
  const shot = async (name: string) => {
    if (process.env.YOKAI_SCREENSHOTS) await page.screenshot({ path: path.join(process.env.YOKAI_SCREENSHOTS, name + '.png') });
  };
  const button = (name: string) => page.getByRole('button', { name, exact: true });
  await page.getByRole('link', { name: 'Settings', exact: true }).click();
  await page.getByRole('navigation', { name: 'Settings pages' }).getByRole('link', { name: 'Devices' }).click();
  await button('Add machine').click();
  await page.getByRole('radio', { name: 'Over SSH' }).click();
  await page.getByRole('textbox', { name: 'SSH address' }).fill('me@mac-mini.local');
  await page.getByRole('radio', { name: 'Over SSH', checked: true }).waitFor();
  await page.getByRole('radio', { name: 'Pairing link', checked: false }).waitFor();
  // The tabs' fill fades across.
  await page.mouse.move(0, 0);
  await page.waitForTimeout(500);
  await shot('ssh-1-add');
  await button('Set up').click();
  const dialog = page.getByRole('dialog', { name: 'Setting up me@mac-mini.local' });
  await dialog.getByText(/Installing and building/).waitFor({ timeout: 30_000 });
  await shot('ssh-2-building');
  await writeFile(go, '');
  const stopped = page.getByRole('dialog', { name: 'Not set up' });
  await stopped.getByText(/ERR_PNPM_OUTDATED_LOCKFILE/).waitFor({ timeout: 15_000 });
  await stopped.getByRole('button', { name: 'Try again', exact: true }).waitFor();
  await shot('ssh-3-failed');
  await stopped.getByRole('button', { name: 'Close', exact: true }).click();
  await stopped.waitFor({ state: 'hidden' });
});
