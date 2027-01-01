import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { test } from 'node:test';
import type { TestContext } from 'node:test';
import type { Page } from 'playwright-core';
import { addProject, launchWorkbench, sidePane } from './workbench';

const zsh = '/bin/zsh';
const skip = !existsSync(zsh);
const mod = process.platform === 'darwin' ? 'Meta' : 'Control';

/** A thread with an agent that takes attachments, and a terminal open beside it. */
async function start(context: TestContext) {
  const launched = await launchWorkbench(context, false, false, { claude: true, shell: zsh, prepareProfile: async (profile) => {
    await writeFile(path.join(profile, '.zshrc'), 'PROMPT="shop %% "\nunsetopt PROMPT_SP\n');
    const folder = path.join(profile, 'workspace');
    await mkdir(path.join(folder, 'src'), { recursive: true });
    await writeFile(path.join(folder, 'src', 'total.ts'), Array.from({ length: 40 }, (_, line) => `export const line${line + 1} = ${line + 1};`).join('\n'));
    await writeFile(path.join(folder, 'check'), '#!/bin/sh\necho "AssertionError: expected -5 to be 0"\necho "  at src/total.ts:12:5"\nfor n in 1 2 3; do echo "detail $n"; done\necho "Tests 1 failed"\nexit 1\n', { mode: 0o755 });
  } });
  const { application, page, workspace } = launched;
  await application.evaluate(({ dialog }, folder) => {
    dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [folder] });
  }, workspace);
  await addProject(page, 'Shop');
  await page.getByRole('button', { name: 'New thread', exact: true }).click();
  await page.getByRole('button', { name: 'Model', exact: true }).getByText('Claude Code default', { exact: true }).waitFor();
  const message = page.getByRole('textbox', { name: 'Message' });
  await message.fill('Hello');
  await message.press('Enter');
  const log = page.getByRole('log', { name: 'Agent conversation' });
  await log.getByRole('group', { name: 'Claude' }).waitFor();
  await page.getByRole('button', { name: 'Send message', exact: true }).waitFor();
  await page.keyboard.press(`${mod}+j`);
  const pane = sidePane(page);
  const shows = (text: string) => pane.locator('.xterm-rows').filter({ hasText: text }).waitFor();
  await shows('shop %');
  const run = async (command: string) => {
    await pane.getByRole('textbox', { name: 'Terminal input' }).focus();
    await page.keyboard.type(command);
    await page.keyboard.press('Enter');
  };
  const waiting = page.getByRole('region', { name: 'Message composer' }).getByRole('list', { name: 'Attachments' }).getByRole('listitem');
  return { ...launched, message, log, pane, shows, run, waiting };
}

const focused = (page: Page) => page.evaluate(() => document.activeElement?.getAttribute('aria-label'));

test('a command that failed fills the message, and the person sends it', { timeout: 90_000, skip }, async (context) => {
  const { page, message, log, pane, run, waiting, relaunch } = await start(context);
  const turns = log.getByRole('article', { name: 'Conversation turn' });
  await run('./check');
  await pane.getByText('./check failed with code 1.').waitFor();
  await message.fill('Look here');
  await pane.getByRole('button', { name: 'Fix', exact: true }).click();
  await waiting.waitFor();
  assert.match(await waiting.innerText(), /\.\/check\s+6 lines/);
  assert.equal((await message.innerText()).replace(/\n+/g, '|'), 'Look here|Fix this error');
  assert.equal(await focused(page), 'Message');
  await pane.getByText('failed with code').waitFor({ state: 'detached' });
  // Nothing goes until the person sends it, and they go on from the end of the words.
  await page.waitForTimeout(300);
  assert.equal(await turns.count(), 1);
  await page.keyboard.type(' today');

  await page.getByRole('button', { name: 'Read ./check' }).click();
  const field = page.getByRole('dialog', { name: './check' }).getByRole('textbox', { name: 'Sent with your message' });
  assert.equal(await field.inputValue(), 'AssertionError: expected -5 to be 0\n  at src/total.ts:12:5\ndetail 1\ndetail 2\ndetail 3\nTests 1 failed');
  await field.fill((await field.inputValue()).replace('detail 2', 'hidden'));
  await page.getByRole('dialog').getByRole('button', { name: 'Save' }).click();
  await message.press('Enter');
  await log.getByText(/Command: \.\/check\\nIt failed with exit code 1\..*hidden/).waitFor();
  assert.match(await turns.last().innerText(), /Fix this error today/);

  // What was sent stays with the message, also after a restart.
  const read = async (within: Page) => {
    const sent = within.getByRole('region', { name: 'Output of ./check' });
    await sent.getByText('Failed with code 1 · 6 lines').waitFor();
    assert.equal(await sent.getByLabel('Output', { exact: true }).innerText(), 'detail 1\nhidden\ndetail 3\nTests 1 failed');
    await sent.getByRole('button').click();
    assert.match(await sent.getByLabel('Output', { exact: true }).innerText(), /^AssertionError/);
  };
  await read(page);
  const title = await page.getByRole('heading', { level: 1 }).innerText();
  const restored = await relaunch();
  await restored.getByRole('link', { name: new RegExp(`^${title}`) }).first().click();
  await read(restored);
});

test('a terminal tab is named for its program, found in, cleared, and its paths open', { timeout: 90_000, skip }, async (context) => {
  const { page, pane, shows, run, waiting, message } = await start(context);
  const tools = pane.getByRole('group', { name: 'Terminal tools' });
  await run('A=secret sleep 2');
  await pane.getByRole('tab', { name: 'sleep', exact: true }).waitFor();
  await pane.getByRole('tab', { name: 'Terminal', exact: true }).waitFor();
  // Stopping a command by hand is no failure.
  await run('sleep 30');
  await pane.getByRole('tab', { name: 'sleep', exact: true }).waitFor();
  await page.keyboard.press('Control+c');
  await pane.getByRole('tab', { name: 'Terminal', exact: true }).waitFor();
  assert.equal(await pane.getByText('failed with code').count(), 0);

  await run('./check; seq -f "row %g" 200');
  await shows('row 200');
  if (process.platform === 'darwin') await page.keyboard.press('Meta+f');
  else await tools.getByRole('button', { name: 'Find in terminal' }).click();
  const find = pane.getByRole('search', { name: 'Find in terminal' });
  await page.keyboard.type('row 1');
  await find.getByText('1/111', { exact: true }).waitFor();
  await page.keyboard.press('Shift+Enter');
  await find.getByText('111/111', { exact: true }).waitFor();
  await pane.locator('.xterm-find-result-decoration:visible').first().waitFor();
  await find.getByRole('textbox').or(find.getByRole('searchbox')).fill('src/total');
  await find.getByText('1/1', { exact: true }).waitFor();
  await page.keyboard.press('Escape');
  await find.waitFor({ state: 'detached' });
  assert.equal(await focused(page), 'Terminal input');

  await run('./check');
  await pane.getByText('./check failed with code 1.').waitFor();
  const link = pane.locator('.xterm-rows span, .xterm-rows > div').filter({ hasText: /^\s*at src\/total\.ts:12:5\s*$/ }).last();
  const box = (await link.boundingBox())!;
  await page.mouse.move(box.x + 60, box.y + 6);
  await page.mouse.move(box.x + 70, box.y + 6);
  await page.waitForTimeout(100);
  await page.mouse.click(box.x + 70, box.y + 6);
  await pane.getByRole('tab', { name: 'total.ts' }).waitFor();
  await pane.getByText('line12', { exact: false }).first().waitFor();

  // The notice is still there on the way back, and the tools take the last lines without any words.
  await pane.getByRole('tab', { name: 'Terminal', exact: true }).click();
  await pane.getByText('./check failed with code 1.').waitFor();
  await tools.getByRole('button', { name: 'Add output to message' }).click();
  await waiting.waitFor();
  assert.match(await waiting.innerText(), /20 lines/);
  assert.equal((await message.innerText()).trim(), '');

  await tools.getByRole('button', { name: 'Terminal options' }).click();
  await page.getByRole('menuitem', { name: 'Clear', exact: true }).click();
  await pane.locator('.xterm-rows').filter({ hasText: 'row' }).waitFor({ state: 'detached' });
  await shows('shop %');
  await pane.getByText('failed with code').waitFor({ state: 'detached' });
  // Nor does it come back with the tab.
  await pane.getByRole('tab', { name: 'total.ts' }).click();
  await pane.locator('.xterm').waitFor({ state: 'detached' });
  await pane.getByRole('tab', { name: 'Terminal', exact: true }).click();
  await shows('shop %');
  assert.equal(await pane.locator('.xterm-rows').filter({ hasText: /row|check/ }).count(), 0);
  await tools.getByRole('button', { name: 'Terminal options' }).click();
  await page.getByRole('menuitem', { name: 'Terminal settings' }).click();
  await page.getByText('Editor and terminal').first().waitFor();
});

test('terminal output that is pasted goes as an attachment, other text as it is', { timeout: 90_000, skip }, async (context) => {
  const { application, page, pane, run, waiting, message } = await start(context);
  // The clipboard of the person running the tests is put back.
  const before = await application.evaluate(({ clipboard }) => clipboard.readText());
  context.after(() => application.evaluate(({ clipboard }, text) => clipboard.writeText(text), before).catch(() => {}));
  await run('./check');
  await pane.getByText('./check failed with code 1.').waitFor();
  const row = async (text: string) => (await pane.locator('.xterm-rows > div').filter({ hasText: text }).last().boundingBox())!;
  const [first, last] = [await row('detail 1'), await row('Tests 1 failed')];
  await page.mouse.move(first.x + 1, first.y + 6);
  await page.mouse.down();
  await page.mouse.move(last.x + 300, last.y + 6, { steps: 4 });
  await page.mouse.up();
  const tools = pane.getByRole('group', { name: 'Terminal tools' });
  await tools.getByRole('button', { name: 'Add selection to message' }).waitFor();
  await page.keyboard.press(process.platform === 'darwin' ? 'Meta+c' : 'Control+Shift+c');
  await message.focus();
  await page.keyboard.press(`${mod}+v`);
  await waiting.waitFor();
  assert.match(await waiting.innerText(), /\.\/check\s+4 lines/);
  assert.equal((await message.innerText()).trim(), '');
  // The same output goes once, and with Shift it is text.
  await page.keyboard.press(`${mod}+v`);
  assert.equal(await waiting.count(), 1);
  // Playwright's own keys do not pass through Electron, whose key this is.
  await application.evaluate(({ BrowserWindow }, modifiers) => {
    for (const type of ['keyDown', 'keyUp'] as const) BrowserWindow.getAllWindows()[0]!.webContents.sendInputEvent({ type, keyCode: 'V', modifiers: modifiers as ['shift', 'meta'] });
  }, ['shift', process.platform === 'darwin' ? 'meta' : 'control']);
  await message.filter({ hasText: 'detail 2' }).waitFor();
  assert.equal(await waiting.count(), 1);
  await message.fill('');
  await application.evaluate(({ clipboard }) => clipboard.writeText('from\nelsewhere'));
  await page.keyboard.press(`${mod}+v`);
  await message.filter({ hasText: 'elsewhere' }).waitFor();
  assert.equal(await waiting.count(), 1);

  await run('exit 3');
  await pane.getByText('The shell exited with code 3.').waitFor();
  assert.equal(await pane.getByRole('tab', { name: 'Terminal', exact: true }).locator('.text-danger').count(), 1);
  await pane.getByRole('button', { name: 'Restart' }).click();
  await pane.getByText('The shell exited').waitFor({ state: 'detached' });
  assert.equal(await pane.getByRole('tab', { name: 'Terminal', exact: true }).locator('.text-danger').count(), 0);

  // With the setting on, letting go of the pointer copies, and the cursor is the one chosen.
  await page.getByRole('link', { name: 'Settings', exact: true }).click();
  await page.getByRole('navigation', { name: 'Settings pages' }).getByRole('link', { name: 'Editor and terminal' }).click();
  await page.getByRole('switch', { name: 'Copy on select' }).click();
  await page.getByRole('radiogroup', { name: 'Cursor shape' }).getByRole('radio', { name: 'Bar' }).click();
  await page.getByRole('button', { name: 'Back to app' }).click();
  await run('./check');
  await pane.getByText('./check failed with code 1.').waitFor();
  await pane.locator('.xterm-cursor-bar').waitFor();
  const [from, to] = [await row('detail 1'), await row('Tests 1 failed')];
  await page.mouse.move(from.x + 1, from.y + 6);
  await page.mouse.down();
  await page.mouse.move(to.x + 300, to.y + 6, { steps: 4 });
  await page.mouse.up();
  let [copied, all] = ['', ''];
  for (let attempt = 0; attempt < 50 && !copied.includes('detail 2'); attempt++) {
    await page.waitForTimeout(50);
    copied = await application.evaluate(({ clipboard }) => clipboard.readText());
  }
  await pane.getByRole('button', { name: 'Terminal options' }).click();
  await page.getByRole('menuitem', { name: 'Copy all output' }).click();
  for (let attempt = 0; attempt < 50 && !all.includes('Tests 1 failed'); attempt++) {
    await page.waitForTimeout(50);
    all = await application.evaluate(({ clipboard }) => clipboard.readText());
  }
  assert.match(all, /AssertionError[\s\S]*Tests 1 failed/);
  assert.match(copied, /^detail 1\s+detail 2/);
});
