import assert from 'node:assert/strict';
import { execFileSync, spawn } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { once } from 'node:events';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { test } from 'node:test';
import { setTimeout as delay } from 'node:timers/promises';
import type { ElectronApplication, Page } from 'playwright-core';
import { createTheme, defaultPreferences } from '@yokai/workbench-contract';
import { filesProfile, inService, launchWorkbench, openThread, sidePane, addProject } from './workbench';

/** Every process as [pid, parent, command]. */
function processes() {
  return execFileSync('ps', ['-axo', 'pid=,ppid=,command='], { encoding: 'utf8' }).split('\n')
    .map((line) => /^\s*(\d+)\s+(\d+)\s+(.*)$/.exec(line)).filter((match) => match !== null)
    .map(([, pid, parent, command]) => ({ pid: Number(pid), parent: Number(parent), command: command! }));
}

/** The services this application started, never another copy's. */
function services(application: ElectronApplication) {
  const parent = application.process().pid;
  return processes().filter((entry) => entry.parent === parent && entry.command.includes('service/entry.js')).map(({ pid }) => pid);
}

function descendants(application: ElectronApplication) {
  const all = processes();
  const found = [application.process().pid!];
  for (const pid of found) found.push(...all.filter(({ parent }) => parent === pid).map((entry) => entry.pid));
  return found.slice(1);
}

const running = (pids: number[]) => processes().filter(({ pid }) => pids.includes(pid));

function killService(application: ElectronApplication) {
  const [service] = services(application);
  assert.ok(service);
  process.kill(service, 'SIGKILL');
  return service;
}

async function send(page: Page, prompt: string) {
  await page.getByRole('textbox', { name: 'Message', exact: true }).fill(prompt);
  await page.getByRole('button', { name: 'Send message', exact: true }).click();
}

const conversation = (page: Page) => page.getByRole('log', { name: 'Agent conversation' });

test('the backend runs in its own process', { timeout: 30_000 }, async (context) => {
  const { application, page } = await launchWorkbench(context);
  await page.getByRole('heading', { name: 'New thread', exact: true }).waitFor();
  const started = services(application);
  assert.equal(started.length, 1);
  await application.close();
  assert.deepEqual(running(started), []);
});

test('a crash keeps the thread', { timeout: 40_000 }, async (context) => {
  const { application, page } = await launchWorkbench(context);
  await page.getByRole('button', { name: 'New thread', exact: true }).click();
  await send(page, 'Before the crash');
  await conversation(page).getByText(/Mock agent received your prompt/).waitFor();
  const loaded = page.waitForEvent('load');
  const crashed = killService(application);
  await loaded;
  const log = conversation(page);
  await log.getByText('Before the crash', { exact: true }).first().waitFor();
  await log.getByText('Response interrupted when Yokai closed.', { exact: true }).waitFor();
  assert.notDeepEqual(services(application), [crashed]);
  assert.equal(services(application).length, 1);
  await send(page, 'After the crash');
  await log.getByText(/Prompt: After the crash/).waitFor();
});

test('a second crash within a minute says so and quits', { timeout: 40_000 }, async (context) => {
  const { application, page, profile } = await launchWorkbench(context);
  const shown = path.join(profile, 'shown.json');
  // The real box would wait for a person.
  await application.evaluate(({ dialog }, file) => {
    dialog.showErrorBox = (...said) => { process.getBuiltinModule('node:fs')!.writeFileSync(file, JSON.stringify(said)); };
  }, shown);
  const loaded = page.waitForEvent('load');
  killService(application);
  await loaded;
  await page.getByRole('heading', { name: 'New thread', exact: true }).waitFor();
  const child = application.process();
  const exited = once(child, 'exit');
  killService(application);
  assert.deepEqual(await exited, [1, null]);
  assert.deepEqual(JSON.parse(await readFile(shown, 'utf8')),
    ['Yokai stopped working', 'Your threads are saved. Open Yokai again to continue.']);
  const log = await readFile(path.join(profile, 'logs', 'main.log'), 'utf8');
  assert.match(log, /The service crashed and was started again \(SIGKILL\)\.\n/);
  assert.match(log, /The service failed: crashed \(SIGKILL\)\.\n/);
});

test('a service told to stop ends the app', { timeout: 30_000 }, async (context) => {
  const { application, page } = await launchWorkbench(context);
  await page.getByRole('heading', { name: 'New thread', exact: true }).waitFor();
  const exited = once(application.process(), 'exit');
  process.kill(services(application)[0]!, 'SIGINT');
  assert.deepEqual(await exited, [0, null]);
});

test('a crash withdraws an open question', { timeout: 40_000 }, async (context) => {
  const { application, page, workspace, profile } = await launchWorkbench(context, false, false, { cursor: true, askTrust: true });
  await application.evaluate(({ dialog }, folder) => {
    dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [folder] });
  }, workspace);
  await addProject(page);
  await page.getByRole('button', { name: 'New thread', exact: true }).click();
  const asked = application.waitForEvent('window');
  await send(page, 'state');
  const question = await asked;
  await question.getByRole('button', { name: 'Trust folder' }).waitFor();
  const closed = question.waitForEvent('close');
  const loaded = page.waitForEvent('load');
  killService(application);
  await Promise.all([closed, loaded]);
  await page.getByRole('heading', { name: 'New thread', exact: true }).waitFor();
  assert.equal(application.windows().length, 1);
  await assert.rejects(readFile(path.join(profile, 'trusted-folders.json')), { code: 'ENOENT' });
  // An agent runs only for a thread, and there is none. Reading its models starts it too, in a folder of Yokai's own.
  assert.equal(await conversation(page).count(), 0);
  assert.equal(await page.getByRole('group', { name: 'No project', exact: true }).getByRole('link').count(), 0);
});

test('a crash withdraws the quit question', { timeout: 40_000 }, async (context) => {
  const workbench = await launchWorkbench(context);
  await workbench.application.close();
  // Tests turn this question off.
  await writeFile(path.join(workbench.profile, 'workbench', 'preferences.json'), JSON.stringify({
    version: 1, preferences: { confirmQuit: true, keepAwake: false, notifyDone: 'never', notifyAsk: 'never' },
  }));
  const page = await workbench.relaunch();
  const application = workbench.current();
  await page.getByRole('button', { name: 'New thread', exact: true }).click();
  await send(page, 'First');
  await page.getByText('Response complete.', { exact: true }).waitFor();
  await page.getByRole('combobox', { name: 'Scenario', exact: true }).click();
  await page.getByRole('option', { name: 'Request approval', exact: true }).click();
  await send(page, 'Second');
  await page.getByRole('button', { name: 'Allow once' }).waitFor();

  const child = application.process();
  try {
    const asked = application.waitForEvent('window');
    await application.evaluate(({ app }) => { setImmediate(() => app.quit()); });
    const question = await asked;
    await question.getByRole('alertdialog', { name: 'Quit Yokai?' }).waitFor();
    const closed = question.waitForEvent('close');
    const loaded = page.waitForEvent('load');
    killService(application);
    await Promise.all([closed, loaded]);
    await conversation(page).getByText('Response interrupted when Yokai closed.', { exact: true }).waitFor();
    assert.equal(application.windows().length, 1);
    await send(page, 'After the crash');
    await conversation(page).getByText(/Prompt: After the crash/).waitFor();
    assert.equal(child.exitCode, null);
  } catch (error) {
    // Closing the app must not wait for an answer.
    child.kill('SIGKILL');
    throw error;
  }
});

test('closing the window is not an answer to its question', { timeout: 40_000 }, async (context) => {
  const { application, page, profile } = await launchWorkbench(context);
  const file = path.join(profile, 'workbench', 'preferences.json');
  const saved = await readFile(file, 'utf8');
  await page.getByRole('link', { name: 'Tools', exact: true }).first().click();
  await page.getByRole('link', { name: 'Data and support', exact: true }).click();
  const asked = application.waitForEvent('window');
  await page.getByRole('button', { name: 'Reset: Reset all settings' }).click();
  await (await asked).getByRole('button', { name: /^Reset/ }).waitFor();
  const exited = once(application.process(), 'exit');
  await application.evaluate(({ BrowserWindow }) => { BrowserWindow.getAllWindows()[0]!.close(); });
  assert.deepEqual(await exited, [0, null]);
  assert.equal(await readFile(file, 'utf8'), saved);
});

test('quitting ends every process', { timeout: 60_000 }, async (context) => {
  const files = filesProfile(randomUUID(), randomUUID(), randomUUID());
  const { application, page } = await launchWorkbench(context, false, false, {
    terminal: true, prepareProfile: async (profile) => {
      await files(profile);
      const source = path.join(profile, 'source');
      execFileSync('git', ['init', '-q', source]);
      execFileSync('git', ['-C', source, 'remote', 'add', 'origin', 'git@gitlab.example.com:group/repo.git']);
      await mkdir(path.join(profile, 'tools'), { recursive: true });
      // A tool that never answers is still running at the end.
      await writeFile(path.join(profile, 'tools', 'glab'), '#!/bin/sh\nexec sleep 299\n', { mode: 0o700 });
    },
  });
  await openThread(page, 'Files conversation', 'saved draft');
  const pane = sidePane(page);
  await pane.getByRole('button', { name: 'Add to the side pane' }).click();
  await page.getByRole('menuitem', { name: 'Pull requests' }).click();
  await pane.getByRole('tab', { name: 'Pull requests' }).waitFor();
  await page.keyboard.press('Meta+j');
  const rows = pane.locator('.xterm-rows');
  await rows.filter({ hasText: '$' }).waitFor();
  await page.keyboard.type('sleep 300 & echo yokai-$((6*7))');
  await page.keyboard.press('Enter');
  await rows.filter({ hasText: 'yokai-42' }).waitFor();

  let pids = descendants(application);
  const commands = () => running(pids).map(({ command }) => command).join('\n');
  // The tool is a shell for a moment before it is the program that hangs.
  for (let waited = 0; waited < 5_000 && !commands().includes('sleep 299'); waited += 100) {
    await delay(100);
    pids = descendants(application);
  }
  // The Keychain tells programs apart: the service runs as Yokai itself.
  const own = await application.evaluate(() => process.execPath);
  const command = running(pids).find((found) => found.command.includes('service/entry.js'))?.command;
  assert.ok(command?.startsWith(own + ' '), command);
  for (const expected of ['service/entry.js', '/bin/sh', 'sleep 299', 'sleep 300']) assert.ok(commands().includes(expected), commands());
  context.after(() => { for (const { pid } of running(pids)) process.kill(pid, 'SIGKILL'); });
  await application.close();
  for (let waited = 0; waited < 12_000 && running(pids).length; waited += 250) await delay(250);
  assert.deepEqual(running(pids), []);
});

test('the window has the saved theme from the start', { timeout: 40_000 }, async (context) => {
  const workbench = await launchWorkbench(context);
  await workbench.application.close();
  const dark = { ...defaultPreferences.themes.dark, base: '#101c2c' };
  await mkdir(path.join(workbench.profile, 'workbench'), { recursive: true });
  await writeFile(path.join(workbench.profile, 'workbench', 'preferences.json'), JSON.stringify({
    version: 1, preferences: { theme: 'dark', themes: { ...defaultPreferences.themes, dark }, confirmQuit: false },
  }));
  await workbench.relaunch();
  const color = await workbench.current().evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0]!.getBackgroundColor());
  assert.equal(color.toLowerCase(), createTheme(dark, 'dark').colors.canvas);
});

/** Keeps the service from starting for this long, as a large history or a locked profile does. */
const slowStart = (ms: number) => inService((ms) => { Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms); }, ms);

test('the loading screen is up before the service, in the saved theme, and leaves with the first page', { timeout: 60_000 }, async (context) => {
  const workbench = await launchWorkbench(context, false, false, { paneOpen: false, service: slowStart(4_000) });
  const ready = (page: Page) => page.getByRole('heading', { name: 'New thread', exact: true });
  const check = async (page: Page, theme: 'dark' | 'light', colors: { canvas: string; ink: string }) => {
    const screen = page.getByRole('status', { name: 'Starting Yokai' });
    await screen.waitFor();
    assert.equal(await ready(page).count(), 0);
    const words = screen.getByText('Opening your threads');
    assert.equal(await words.isVisible(), false);
    const drawn = await screen.evaluate((element) => {
      const { backgroundColor, color } = getComputedStyle(element);
      return [backgroundColor, color].map((value) => '#' + value.match(/\d+/g)!.map((part) => Number(part).toString(16).padStart(2, '0')).join(''));
    });
    assert.deepEqual(drawn, [colors.canvas, colors.ink], theme);
    await words.waitFor();
    await ready(page).waitFor({ timeout: 15_000 });
    await screen.waitFor({ state: 'detached' });
  };
  const mode = await workbench.application.evaluate(({ nativeTheme }) => nativeTheme.shouldUseDarkColors ? 'dark' as const : 'light' as const);
  await check(workbench.page, mode, createTheme(defaultPreferences.themes[mode], mode).colors);
  await workbench.application.close();
  const light = { ...defaultPreferences.themes.light, base: '#fff0e0' };
  await writeFile(path.join(workbench.profile, 'workbench', 'preferences.json'), JSON.stringify({
    version: 1, preferences: { theme: 'light', themes: { ...defaultPreferences.themes, light }, confirmQuit: false },
  }));
  await check(await workbench.relaunch(), 'light', createTheme(light, 'light').colors);
});

test('a service that cannot start says so over the loading screen and quits', { timeout: 30_000 }, async (context) => {
  const { application, page, profile } = await launchWorkbench(context, false, false, {
    paneOpen: false, service: inService((ms) => { Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms); process.exit(1); }, 3_000),
  });
  const shown = path.join(profile, 'shown.json');
  const exited = once(application.process(), 'exit');
  await application.evaluate(({ dialog }, file) => {
    dialog.showErrorBox = (...said) => { process.getBuiltinModule('node:fs')!.writeFileSync(file, JSON.stringify(said)); };
  }, shown);
  await page.getByRole('status', { name: 'Starting Yokai' }).waitFor();
  assert.deepEqual(await exited, [1, null]);
  assert.deepEqual(JSON.parse(await readFile(shown, 'utf8')), ['Yokai could not start', 'Open Yokai again. If this keeps happening, check the log.']);
});

test('closing the window while Yokai starts quits it', { timeout: 30_000 }, async (context) => {
  const { application, page } = await launchWorkbench(context, false, false, { paneOpen: false, service: slowStart(3_000) });
  await page.getByRole('status', { name: 'Starting Yokai' }).waitFor();
  const started = services(application);
  const exited = once(application.process(), 'exit');
  await application.evaluate(({ BrowserWindow }) => { BrowserWindow.getAllWindows()[0]!.close(); });
  assert.deepEqual(await exited, [0, null]);
  assert.deepEqual(running(started), []);
});

test('a second copy on the same profile leaves the first working', { timeout: 30_000 }, async (context) => {
  const { application, page, profile } = await launchWorkbench(context);
  await page.getByRole('heading', { name: 'New thread', exact: true }).waitFor();
  const started = services(application);
  const second = spawn(application.process().spawnfile, [`--user-data-dir=${profile}`, '.'], { stdio: 'ignore' });
  context.after(() => { if (second.exitCode === null) second.kill('SIGKILL'); });
  assert.deepEqual(await once(second, 'exit'), [0, null]);
  assert.deepEqual(services(application), started);
  await send(page, 'Still here');
  await conversation(page).getByText(/Prompt: Still here/).waitFor();
});
