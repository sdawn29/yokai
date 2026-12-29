import assert from 'node:assert/strict';
import { access, mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { test } from 'node:test';
import { addProject, launchWorkbench } from './workbench';

test('what turns changed is undone from their card, redone, and the agent is told', { timeout: 60_000 }, async (context) => {
  const app = await launchWorkbench(context, false, true);
  const { application, workspace, profile } = app;
  let { page } = app;
  const read = (name: string) => readFile(path.join(workspace, name), 'utf8');
  const exists = (name: string) => access(path.join(workspace, name)).then(() => true, () => false);
  await mkdir(path.join(workspace, 'src'));
  await writeFile(path.join(workspace, 'src/tax.ts'), 'round(total)\n');
  await writeFile(path.join(workspace, 'src/labels.ts'), 'plain\n');
  await writeFile(path.join(profile, 'edits.json'), JSON.stringify({
    'Fix the tax.': { files: { 'src/tax.ts': 'round(line)\n' }, reply: 'Rounded for each line.' },
    'Use currency labels.': { files: { 'src/labels.ts': 'currency\n', 'src/currency.ts': 'new\n' }, command: 'pnpm add currency.js', reply: 'Labels use it.' },
    'Go on.': { reply: 'Going on.' },
    'Hold.': { reply: 'Holding.', hold: true },
  }));
  await application.evaluate(({ dialog }, folder) => {
    dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [folder] });
  }, workspace);
  await addProject(page, 'Storefront');
  const button = (name: string) => page.getByRole('button', { name, exact: true });
  const send = async (text: string, reply: string) => {
    await page.getByRole('textbox', { name: 'Message' }).fill(text);
    await button('Send message').click();
    await page.getByRole('log').getByText(reply, { exact: true }).waitFor();
  };
  await button('New thread').click();
  await send('Fix the tax.', 'Rounded for each line.');
  await button('Undo changes').waitFor();
  await send('Use currency labels.', 'Labels use it.');

  // The last turn alone.
  await button('Undo changes').click();
  const last = page.getByRole('alertdialog', { name: 'Undo the last turn’s changes?' });
  await last.getByText('pnpm add currency.js').waitFor();
  assert.equal(await last.getByRole('checkbox', { checked: true }).count(), 2);
  await last.getByRole('button', { name: 'Undo 2 files' }).click();
  await last.waitFor({ state: 'hidden' });
  await page.getByText('2 files undone. Codex is told with your next message.').waitFor();
  assert.equal(await read('src/labels.ts'), 'plain\n');
  assert.equal(await exists('src/currency.ts'), false);
  assert.equal(await page.evaluate(() => document.activeElement?.getAttribute('role')), 'log');
  // One undo at a time.
  assert.equal(await button('Undo from here').count(), 0);

  // The way back survives a restart.
  page = await app.relaunch();
  await page.getByRole('link', { name: /Fix the tax/ }).click();
  await button('Redo').click();
  await button('Undo changes').waitFor();
  assert.equal(await read('src/labels.ts'), 'currency\n');
  assert.equal(await read('src/currency.ts'), 'new\n');

  // From the first turn, keeping a file the person edited since.
  await writeFile(path.join(workspace, 'src/labels.ts'), 'mine\n');
  await button('Undo from here').click();
  const both = page.getByRole('alertdialog', { name: 'Undo the last 2 turns’ changes?' });
  await both.getByText('You edited it since').waitFor();
  assert.equal(await both.getByRole('checkbox', { name: 'Put back labels.ts' }).isChecked(), false);
  // One that changes while the question is open is not written over.
  await writeFile(path.join(workspace, 'src/tax.ts'), 'typing\n');
  await both.getByRole('button', { name: 'Undo 2 files' }).click();
  await both.getByText('tax.ts changed just now. No file was changed. Look at the list again.').waitFor();
  assert.equal(await exists('src/currency.ts'), true);
  await both.getByRole('checkbox', { name: 'Put back tax.ts' }).check();
  await both.getByRole('button', { name: 'Try again' }).click();
  await both.waitFor({ state: 'hidden' });
  assert.deepEqual([await read('src/tax.ts'), await read('src/labels.ts'), await exists('src/currency.ts')], ['round(total)\n', 'mine\n', false]);

  await send('Go on.', 'Going on. Told of an undo.');
  assert.equal(await button('Redo').count(), 0);
  assert.equal(await page.getByText(/undone\. Codex is told/).count(), 0);

  // Another thread at work in the folder has to finish first.
  await button('New thread').click();
  await page.getByRole('log').waitFor({ state: 'hidden' });
  await send('Hold.', 'Holding.');
  await page.getByRole('link', { name: /Fix the tax/ }).click();
  await button('Undo changes').click();
  const busy = page.getByRole('alertdialog');
  await busy.getByText('“Hold.” is working in this folder. Wait for it to finish.').waitFor();
  assert.equal(await busy.getByRole('button', { name: /^Undo \d/ }).isDisabled(), true);
});
