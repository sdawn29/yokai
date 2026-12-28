import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { mkdir, writeFile } from 'node:fs/promises';
import https from 'node:https';
import path from 'node:path';
import { test } from 'node:test';
import { setTimeout as delay } from 'node:timers/promises';
import type { Page } from 'playwright-core';
import { filesProfile, launchWorkbench } from './workbench';

function request(url: string) {
  return new Promise<{ status: number }>((resolve, reject) => {
    const sent = https.request(url, { rejectUnauthorized: false, agent: false }, (answer) => {
      answer.resume();
      answer.on('end', () => resolve({ status: answer.statusCode! }));
    });
    sent.on('error', reject);
    sent.end();
  });
}

test('a phone is paired and removed from Settings, and Yokai stays while remote access is on', { timeout: 60_000 }, async (context) => {
  // A free port on this computer only, so that the test neither meets a running Yokai nor the network.
  Object.assign(process.env, { YOKAI_REMOTE_PORT: '0', YOKAI_REMOTE_BIND: '127.0.0.1' });
  let root = '';
  // An empty home, so that walking folders from the phone meets none of the person's own.
  const launched = await launchWorkbench(context, false, false, { terminal: true, prepareProfile: async (profile) => {
    await mkdir(path.join(profile, 'my-app'));
    await filesProfile(randomUUID(), randomUUID(), randomUUID())(profile);
    root = path.join(profile, 'source');
    const git = (...args: string[]) => execFileSync('git', ['-C', root, '-c', 'user.name=Test', '-c', 'user.email=test@example.invalid', '-c', 'commit.gpgsign=false', ...args], { stdio: 'ignore' });
    git('init', '--quiet', '--initial-branch=main');
    git('add', '.');
    git('commit', '--quiet', '-m', 'first');
    await writeFile(path.join(root, 'notes', 'note.txt'), 'Another folder, changed');
    await writeFile(path.join(root, 'src', 'added.ts'), 'export const added = true;\n');
  } });
  const { application } = launched;
  let page = launched.page;
  // The link is read from here, and the clipboard of the person running the tests is left alone.
  await application.evaluate(({ clipboard }) => {
    clipboard.writeText = async (text) => { (globalThis as { copied?: string }).copied = text; };
  });
  const shot = async (name: string, target: Page = page) => {
    if (process.env.YOKAI_SHOTS) await target.screenshot({ path: path.join(process.env.YOKAI_SHOTS, name + '.png') });
  };
  const openDevices = async () => {
    await page.getByRole('link', { name: 'Settings', exact: true }).click();
    await page.getByRole('navigation', { name: 'Settings pages' }).getByRole('link', { name: 'Devices' }).click();
    return page.getByRole('main');
  };
  const answer = async (button: string, open: () => Promise<unknown>, name?: string) => {
    const opened = application.waitForEvent('window');
    await open();
    const question = await opened;
    const choice = question.getByRole('button', { name: button, exact: true });
    await choice.waitFor();
    if (name) await shot(name, question);
    await choice.click();
  };

  let main = await openDevices();
  const toggle = main.getByRole('switch', { name: 'Allow paired devices to connect' });
  await toggle.waitFor();
  await shot('1-off');
  await answer('Turn on', () => toggle.click());
  await main.getByText('No devices yet.', { exact: false }).waitFor();
  await shot('2-on');

  await main.getByRole('button', { name: 'Add device' }).click();
  const dialog = page.getByRole('dialog', { name: 'Add device' });
  await dialog.getByRole('img', { name: 'Pairing code' }).waitFor();
  await shot('3-code');
  await dialog.getByRole('button', { name: 'Copy link' }).click();
  const link = new URL(await application.evaluate(() => (globalThis as { copied?: string }).copied!));
  const address = `https://127.0.0.1:${link.port}`;

  // The phone is a window of its own with nothing shared with Yokai, so that the page's own script runs.
  const openPhone = async () => {
    const opened = application.waitForEvent('window');
    await application.evaluate(({ BrowserWindow, session }) => {
      session.fromPartition('phone').setCertificateVerifyProc((_request, done) => done(0));
      const phone = new BrowserWindow({ width: 390, height: 700, webPreferences: { partition: 'phone' } });
      (globalThis as { phone?: Electron.BrowserWindow }).phone = phone;
      void phone.loadURL('about:blank');
    });
    return opened;
  };
  const visit = (url: string) => application.evaluate(async (_electron, target) => {
    await (globalThis as { phone?: Electron.BrowserWindow }).phone!.loadURL(target, { userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) Version/18.0 Mobile/15E148 Safari/604.1' });
  }, url);
  let phone = await openPhone();
  await answer('Allow', async () => {
    await visit(address + '/pair' + link.hash);
    await phone.getByRole('heading', { name: 'Approve on your Mac' }).waitFor();
    assert.equal(new URL(phone.url()).hash, '', 'the code leaves the address bar');
    await shot('6-phone-waiting', phone);
  }, '4-approve');
  // The pairing page gives way to the app, served by the Mac.
  await phone.getByRole('main').waitFor({ timeout: 15_000 });
  await shot('7-phone-app', phone);

  // A thread started on the phone runs on the Mac, and its reply streams back.
  const message = phone.getByRole('textbox', { name: 'Message' });
  const send = phone.getByRole('button', { name: 'Send message' });
  // Return starts a line on a phone, whose keyboard has no Shift and Return.
  await message.fill('Say hello');
  await message.press('Enter');
  await message.pressSequentially('from the phone');
  assert.equal(await phone.getByRole('button', { name: 'Copy reply' }).count(), 0);
  await send.click();
  await phone.getByRole('button', { name: 'Copy reply' }).waitFor({ timeout: 15_000 });
  await shot('8-phone-reply', phone);
  await phone.getByRole('combobox', { name: 'Scenario', exact: true }).click();
  await phone.getByRole('option', { name: /approval/i }).click();
  await message.fill('Change a file');
  await shot('8b-phone-draft', phone);
  await send.click();
  const allow = phone.getByRole('button', { name: /^Allow once/ });
  await allow.waitFor({ timeout: 15_000 });
  await shot('9-phone-approval', phone);
  await allow.click();
  await allow.waitFor({ state: 'hidden' });

  // A project is added by walking the Mac's folders on the phone, which opens no dialog on the Mac.
  const threads = phone.getByRole('button', { name: /^Threads/ });
  // The rooms slide for a moment, and a click on a moving one would have Playwright scroll them itself.
  const rested = () => phone.waitForFunction(() => {
    const strip = document.querySelector('.workspace-shell')!;
    const room = strip.querySelector('[data-room]:not([inert])');
    return room && Math.abs(room.getBoundingClientRect().left) < 1;
  });
  await threads.click();
  await rested();
  await phone.getByRole('button', { name: 'Add project' }).click();
  await shot('10-phone-add-project', phone);
  const adding = phone.getByRole('dialog').last();
  await adding.getByRole('button', { name: /folder/i }).first().click();
  const picker = phone.getByRole('list', { name: 'Folders on your Mac' });
  await picker.getByRole('button', { name: 'my-app' }).click();
  await shot('11-phone-folders', phone);
  await phone.getByRole('button', { name: /^(Add|Choose|Select)/ }).last().click();
  await picker.waitFor({ state: 'hidden' });
  await shot('12-phone-project-added', phone);
  await phone.getByRole('dialog').getByRole('button', { name: 'Cancel', exact: true }).click();

  // The list is narrowed to a project, and a thread that needs an answer is a face above it whatever the filter.
  const all = phone.getByRole('list', { name: 'All threads' });
  await phone.getByRole('group', { name: 'Projects' }).getByRole('button', { name: 'No project' }).click();
  await all.getByRole('link', { name: /^Files conversation/ }).waitFor({ state: 'hidden' });
  await phone.getByRole('button', { name: 'All', exact: true }).click();
  await all.getByRole('link', { name: /^Files conversation/ }).click();
  await rested();
  await phone.getByRole('combobox', { name: 'Scenario', exact: true }).click();
  await phone.getByRole('option', { name: /approval/i }).click();
  await message.fill('Change another file');
  await send.click();
  await allow.waitFor({ timeout: 15_000 });
  await threads.click();
  await rested();
  await phone.getByRole('button', { name: 'No project' }).click();
  await phone.getByRole('list', { name: 'Happening now' }).getByRole('link', { name: /^Files conversation.*Needs you/ }).click();
  await rested();
  await allow.click();
  await allow.waitFor({ state: 'hidden' });
  await threads.click();
  await rested();
  await phone.getByRole('button', { name: 'All', exact: true }).click();
  // Search opens from the list too.
  await phone.getByRole('button', { name: 'Search', exact: true }).click();
  await phone.getByRole('combobox', { name: 'Search conversations and commands' }).fill('Files conv');
  await phone.getByRole('option', { name: /Files conversation/ }).waitFor();
  await shot('13-phone-search', phone);
  await phone.keyboard.press('Escape');

  // A phone shows the tree or the file, and comes back to the tree.
  await phone.getByRole('link', { name: /^Files conversation/ }).click();
  await rested();
  // A long title is cut short inside its island, between the two buttons.
  assert.equal(await phone.getByRole('button', { name: 'Thread actions' }).evaluate((button) => {
    const title = button.querySelector('.truncate')!, was = title.textContent;
    title.textContent = 'A thread title far too long for the room between the two buttons of a phone';
    const island = button.parentElement!.getBoundingClientRect();
    const fits = Array.from(button.querySelectorAll('.truncate, svg')).every((part) => {
      const box = part.getBoundingClientRect();
      return box.left >= island.left && box.right <= island.right;
    });
    title.textContent = was;
    return fits;
  }), true);
  await phone.getByRole('button', { name: 'Workspace', exact: true }).click();
  await rested();
  const views = phone.getByRole('navigation', { name: 'Workspace views' });
  await views.getByRole('button', { name: 'Files', exact: true }).click();
  const tree = phone.getByRole('tree', { name: 'Workspace file tree' });
  await tree.getByText('source', { exact: true }).click();
  await tree.getByText('notes', { exact: true }).click();
  await tree.getByText('note.txt', { exact: true }).click();
  await phone.getByRole('button', { name: 'Back to files' }).waitFor();
  await tree.waitFor({ state: 'hidden' });
  await phone.getByRole('button', { name: 'Back to files' }).click();
  await tree.waitFor();

  // The keys a phone lacks reach the shell: Ctrl and D end a program that reads until then.
  await views.getByRole('button', { name: 'Terminal', exact: true }).click();
  const shell = phone.getByRole('textbox', { name: 'Terminal input' });
  const screen = phone.locator('.xterm-rows');
  await screen.getByText('$', { exact: false }).first().waitFor({ timeout: 15_000 });
  // On a phone's connection a request can be overtaken by the next, and the keys must still arrive in order.
  let requests = 0;
  await phone.route('**/rpc?*', async (route) => {
    if (route.request().postData()?.includes('writeTerminal') && requests++ % 2 === 0) await delay(80);
    await route.continue();
  });
  await shell.pressSequentially('cat && echo ended-by-key');
  await shell.press('Enter');
  await phone.getByRole('button', { name: 'Control' }).click();
  await shell.pressSequentially('d');
  await screen.getByText(/^ended-by-key/).waitFor();
  await phone.unroute('**/rpc?*');
  // Closing the one terminal leaves a view behind, and the options in the header can be reached.
  await phone.getByRole('button', { name: 'Close Terminal' }).click();
  await views.getByRole('button', { name: 'Changes', exact: true }).click();
  await phone.getByRole('button', { name: 'More options' }).click();
  await phone.getByRole('menuitem', { name: 'Refresh changes' }).waitFor();
  await phone.keyboard.press('Escape');
  await phone.getByRole('menuitem', { name: 'Refresh changes' }).waitFor({ state: 'hidden' });
  // The same layout as the desktop: the files open in place, under one heading.
  await phone.getByText('2 unread').waitFor();
  await phone.getByRole('button', { name: 'Commit 1 file', exact: true }).waitFor();
  await shot('15-phone-changes', phone);
  // Committing is a sheet over the files.
  await phone.getByRole('button', { name: 'Commit 1 file', exact: true }).click();
  const sheet = phone.getByRole('dialog', { name: 'Commit 1 file' });
  await sheet.getByRole('textbox', { name: 'Commit message' }).waitFor();
  await phone.waitForTimeout(700);
  await shot('15b-phone-commit', phone);
  await phone.keyboard.press('Escape');
  await sheet.waitFor({ state: 'hidden' });
  // The first file is open; opening the next one reads both.
  const changed = phone.getByRole('region', { name: 'Files changed' });
  await phone.getByRole('region', { name: 'Changes to notes/note.txt' }).getByText('Another folder, changed').waitFor();
  await changed.getByRole('button', { name: /added\.ts, added/ }).click();
  await phone.getByRole('region', { name: /^Changes to .*added\.ts$/ }).waitFor();
  await phone.getByText('2 unread').waitFor({ state: 'detached' });
  await shot('16-phone-changed-file', phone);
  // The tree lies over the files until one is chosen.
  await phone.getByRole('button', { name: 'Show file tree' }).click();
  const changedTree = phone.getByRole('tree', { name: 'Changed files' });
  await phone.waitForTimeout(700);
  await shot('16b-phone-tree', phone);
  await changedTree.getByRole('treeitem', { name: 'note.txt' }).click();
  await changedTree.waitFor({ state: 'hidden' });
  await phone.getByRole('radio', { name: 'Commits' }).click();
  await phone.getByRole('navigation', { name: 'Commits' }).waitFor();
  await phone.getByRole('radio', { name: 'Commits', checked: true }).waitFor();
  await phone.getByText('Loading changes').waitFor({ state: 'detached' });
  await phone.waitForTimeout(700);
  await shot('16c-phone-commits', phone);
  await phone.getByRole('button', { name: 'Back to chat' }).click();
  await rested();

  // The three rooms are also swiped between, and the one that is left takes no focus.
  const swipe = (to: number) => phone.locator('.workspace-shell').evaluate((strip, room) => { strip.dispatchEvent(new Event('touchstart')); strip.scrollTo({ left: room * strip.clientWidth, behavior: 'smooth' }); }, to);
  await swipe(2);
  await phone.locator('main[inert]').waitFor();
  await swipe(1);
  await phone.locator('#home-utility[inert]').waitFor({ state: 'attached' });
  await phone.locator('main:not([inert])').waitFor();

  // Settings open on the phone, without the buttons that only act on the Mac's screen.
  await threads.click();
  await phone.getByRole('link', { name: 'Settings', exact: true }).click();
  const openSettings = async (name: string) => {
    const pages = phone.getByRole('button', { name: 'Settings pages' });
    await rested();
    if (await phone.locator('main:not([inert])').count()) await pages.click();
    await rested();
    await phone.getByRole('navigation', { name: 'Settings pages' }).getByRole('link', { name, exact: true }).click();
  };
  // A choice's words are shown whole, in the phone's larger text.
  await openSettings('General');
  const titles = phone.getByRole('main').getByText('Generated by the agent', { exact: true }).first();
  await titles.waitFor();
  assert.equal(await titles.evaluate((words) => words.scrollWidth <= words.clientWidth), true);
  await shot('17-phone-settings-general', phone);
  await openSettings('Data and support');
  await phone.getByRole('main').getByRole('button', { name: 'Copy diagnostics' }).waitFor();
  await rested();
  await shot('18-phone-settings-data', phone);
  assert.equal(await phone.getByRole('button', { name: 'Show folder' }).count(), 0);
  // Choosing the page already open puts the sidebar away too.
  await openSettings('Data and support');
  await phone.locator('main:not([inert])').waitFor();
  // A search answers in the list, and a result opens its page.
  await rested();
  await phone.getByRole('button', { name: 'Settings pages' }).click();
  await rested();
  await phone.getByRole('searchbox', { name: 'Search settings' }).or(phone.getByRole('textbox', { name: 'Search settings' })).fill('delete');
  await shot('19-phone-settings-search', phone);
  await phone.getByRole('button', { name: 'Open General', exact: true }).click();
  await rested();
  await phone.locator('main:not([inert])').waitFor();
  const me = () => phone.evaluate(() => fetch('/me').then((reply) => reply.status));
  await main.getByText('iPhone, Safari', { exact: true }).waitFor();
  await dialog.waitFor({ state: 'hidden' });
  await shot('5-paired');
  assert.equal(await me(), 200);

  // Gone before Yokai's window is, so that closing that one closes the last.
  await application.evaluate(() => { (globalThis as { phone?: Electron.BrowserWindow }).phone!.destroy(); });
  await application.evaluate(({ BrowserWindow }) => { BrowserWindow.getAllWindows()[0]?.close(); });
  await page.waitForEvent('close');
  assert.equal((await request(address + '/me')).status, 401, 'Yokai keeps running');
  const reopened = application.waitForEvent('window');
  await application.evaluate(({ app }) => { app.emit('activate'); });
  page = await reopened;
  page.setDefaultTimeout(5000);

  main = await openDevices();
  await main.getByRole('button', { name: 'Remove iPhone, Safari' }).click();
  await page.getByRole('alertdialog', { name: 'Remove this device?' }).getByRole('button', { name: 'Remove', exact: true }).click();
  await main.getByText('No devices yet.', { exact: false }).waitFor();
  phone = await openPhone();
  await visit(address + '/pair');
  await phone.getByRole('heading', { name: 'This code no longer works' }).waitFor();
  await shot('8-phone-removed', phone);
  assert.equal(await me(), 401);
  await application.evaluate(() => { (globalThis as { phone?: Electron.BrowserWindow }).phone!.destroy(); });
  await main.getByRole('switch', { name: 'Allow paired devices to connect' }).click();
  await main.getByText('A laptop also accepts connections', { exact: false }).waitFor();
  await assert.rejects(request(address + '/me'), { code: 'ECONNREFUSED' });
});
