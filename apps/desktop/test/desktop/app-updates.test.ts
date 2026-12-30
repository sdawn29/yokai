import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { test } from 'node:test';
import type { TestContext } from 'node:test';
import { launchWorkbench } from './workbench';

const half = 100_000;
const sha256 = createHash('sha256').update(Buffer.alloc(half * 2, 1)).digest('hex');

/** An installed 0.1.1 with a made-up GitHub and updater, so nothing is downloaded, installed or restarted. */
async function installed(context: TestContext, confirmQuit = false) {
  const workbench = await launchWorkbench(context);
  const { profile } = workbench;
  let { page } = workbench;
  if (confirmQuit) {
    // Tests turn this question off.
    await workbench.application.close();
    await writeFile(path.join(profile, 'workbench', 'preferences.json'), JSON.stringify({
      version: 1, preferences: { confirmQuit, keepAwake: false, notifyDone: 'never', notifyAsk: 'never' },
    }));
    page = await workbench.relaunch();
    await page.getByRole('link', { name: 'Settings', exact: true }).waitFor();
  }
  const application = workbench.current();
  const exe = path.join(profile, 'Applications', 'Yokai.app', 'Contents', 'MacOS', 'Yokai');
  await mkdir(path.dirname(exe), { recursive: true });
  await application.evaluate(({ app, autoUpdater, shell }, { exe, half, sha256 }) => {
    const state = globalThis as unknown as { online: boolean; more(): void; opened: string[]; feeds: string[]; restarts: number };
    Object.assign(state, { online: true, opened: [], feeds: [], restarts: 0 });
    app.getVersion = () => '0.1.1';
    const getPath = app.getPath.bind(app);
    app.getPath = (name) => name === 'exe' ? exe : getPath(name);
    shell.openExternal = async (url) => { state.opened.push(url); };
    autoUpdater.setFeedURL = (options) => { state.feeds.push(options.url); };
    autoUpdater.checkForUpdates = () => { setTimeout(() => autoUpdater.emit('update-downloaded'), 50); };
    autoUpdater.quitAndInstall = () => { state.restarts += 1; };
    globalThis.fetch = async (url, init) => {
      if (!state.online) throw new TypeError('fetch failed');
      if (String(url).startsWith('https://api.github.com/')) return Response.json({
        tag_name: 'v0.2.0', body: '## What\'s Changed\n* Update Yokai from inside the app by @someone in https://github.com/sdawn29/yokai/pull/11',
        assets: [{ name: `Yokai-0.2.0-${process.arch}.zip`, size: half * 2, digest: `sha256:${sha256}`,
          browser_download_url: `https://github.com/sdawn29/yokai/releases/download/v0.2.0/Yokai-0.2.0-${process.arch}.zip` }],
      });
      return new Response(new ReadableStream({
        start(controller) {
          controller.enqueue(new Uint8Array(half).fill(1));
          init?.signal?.addEventListener('abort', () => controller.error(new Error('stopped')));
          state.more = () => { controller.enqueue(new Uint8Array(half).fill(1)); controller.close(); };
        },
      }));
    };
  }, { exe, half, sha256 });
  const main = <T>(read: (state: { online: boolean; more(): void; opened: string[]; feeds: string[]; restarts: number }) => T) =>
    application.evaluate((_electron, source) => (0, eval)(`(${source})`)(globalThis) as T, read.toString());
  // The page asked before the version above was put in place.
  await page.reload();
  const openSettings = async () => {
    await page.getByRole('link', { name: 'Settings', exact: true }).click();
    await page.getByRole('navigation', { name: 'Settings pages' }).getByRole('link', { name: 'Data and support' }).click();
  };
  if (!confirmQuit) await openSettings();
  return { application, page, main, openSettings, version: page.getByRole('region', { name: 'Version', exact: true }) };
}

test('Yokai says a new version is out, downloads it when asked and restarts into it', { timeout: 40_000 }, async (context) => {
  const { page, main, version } = await installed(context);
  const footer = page.locator('.sidebar-footer');
  await version.getByText('Yokai 0.1.1', { exact: true }).waitFor();
  await version.getByText('Not checked for updates yet.').waitFor();
  assert.equal(await footer.getByRole('button', { name: /0\.2\.0/ }).count(), 0);

  await version.getByRole('button', { name: 'Check for updates' }).click();
  await version.getByText('0.2.0 is available, 0 MB.').waitFor();
  await footer.getByRole('button', { name: 'Update to Yokai 0.2.0' }).click();
  const dialog = page.getByRole('dialog', { name: 'Yokai 0.2.0' });
  await dialog.getByText('Update Yokai from inside the app', { exact: true }).waitFor();
  await dialog.getByRole('button', { name: 'Update', exact: true }).click();
  await dialog.getByRole('button', { name: 'Cancel download' }).click();
  await dialog.getByRole('button', { name: 'Update', exact: true }).click();
  await dialog.getByRole('button', { name: 'Cancel download' }).waitFor();

  // The download goes on behind a closed dialog.
  await dialog.getByRole('button', { name: 'Close' }).click();
  await dialog.waitFor({ state: 'detached' });
  await version.getByText(/^Downloading 0\.2\.0/).waitFor();
  await footer.getByRole('button', { name: 'Downloading Yokai 0.2.0, 50%' }).waitFor();
  await main((state) => state.more());
  await version.getByText('0.2.0 is ready. It also installs when you quit.').waitFor();
  const [feed, ...others] = await main((state) => state.feeds);
  assert.match(feed!, /^file:\/\/.*feed\.json$/);
  assert.equal(others.length, 0);
  assert.equal(await main((state) => state.restarts), 0);
  await footer.getByRole('button', { name: 'Restart to update to Yokai 0.2.0' }).click();
  await dialog.getByRole('button', { name: 'Restart' }).click();
  for (let tries = 0; await main((state) => state.restarts) === 0; tries += 1) {
    assert.ok(tries < 50, 'Yokai restarts');
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
});

test('Yokai says when GitHub cannot be reached and opens the release page', { timeout: 30_000 }, async (context) => {
  const { page, main, version } = await installed(context);
  await main((state) => { state.online = false; });
  await version.getByRole('button', { name: 'Check for updates' }).click();
  await version.getByRole('alert').filter({ hasText: 'could not reach GitHub' }).waitFor();
  await main((state) => { state.online = true; });
  await version.getByRole('button', { name: 'Check for updates' }).click();
  await version.getByRole('button', { name: 'Release notes' }).click();
  await version.getByRole('button', { name: 'Update', exact: true }).waitFor();
  assert.deepEqual(await main((state) => state.opened), ['https://github.com/sdawn29/yokai/releases/tag/v0.2.0']);
  assert.equal(await version.getByRole('alert').count(), 0);
  const automatic = version.getByRole('switch', { name: 'Check for updates automatically' });
  await automatic.click();
  await automatic.and(page.locator('[aria-checked="false"]')).waitFor();
});

test('restarting asks first while a turn runs', { timeout: 40_000 }, async (context) => {
  const { application, page, main, openSettings, version } = await installed(context, true);
  async function send(prompt: string) {
    await page.getByRole('textbox', { name: 'Message', exact: true }).fill(prompt);
    await page.getByRole('button', { name: 'Send message', exact: true }).click();
  }
  try {
    await page.getByRole('button', { name: 'New thread', exact: true }).click();
    await send('First');
    await page.getByText('Response complete.', { exact: true }).waitFor();
    await page.getByRole('combobox', { name: 'Scenario', exact: true }).click();
    await page.getByRole('option', { name: 'Request approval', exact: true }).click();
    await send('Second');
    await page.getByRole('button', { name: 'Allow once' }).waitFor();

    await openSettings();
    await version.getByRole('button', { name: 'Check for updates' }).click();
    await version.getByRole('button', { name: 'Update', exact: true }).click();
    const dialog = page.getByRole('dialog', { name: 'Yokai 0.2.0' });
    await dialog.getByRole('button', { name: 'Update', exact: true }).click();
    await dialog.getByText(/^0 of/).waitFor();
    await main((state) => state.more());
    for (const [answer, restarts] of [['Cancel', 0], ['Restart', 1]] as const) {
      const asked = application.waitForEvent('window');
      await dialog.getByRole('button', { name: 'Restart' }).click();
      const question = await asked;
      await question.getByRole('alertdialog', { name: 'Restart Yokai?' }).waitFor();
      const closed = question.waitForEvent('close');
      await question.getByRole('button', { name: answer, exact: true }).click();
      await closed;
      for (let tries = 0; tries < 20 && await main((state) => state.restarts) !== 1; tries += 1) await new Promise((resolve) => setTimeout(resolve, 100));
      assert.equal(await main((state) => state.restarts), restarts);
    }
  } catch (error) {
    // Closing the app must not wait for an answer.
    application.process().kill('SIGKILL');
    throw error;
  }
});
