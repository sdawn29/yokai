import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import path from 'node:path';
import { test } from 'node:test';
import type { Page } from 'playwright-core';
import { launchWorkbench, chooseEffort, modelRow, togglePlan } from './workbench';

/** Saves a picture for review when YOKAI_SCREENSHOTS names a folder. */
async function capture(page: Page, name: string) {
  if (!process.env.YOKAI_SCREENSHOTS) return;
  await page.waitForTimeout(300);
  await page.screenshot({ path: path.join(process.env.YOKAI_SCREENSHOTS, name) });
}

test('Claude Code advertises its models, and receives every project root', { timeout: 40_000 }, async (context) => {
  const { application, page, workspace } = await launchWorkbench(context, false, false, { claude: true });
  const shared = path.join(workspace, 'shared');
  await mkdir(shared);
  await application.evaluate(({ dialog }, folders) => {
    dialog.showOpenDialog = async () => ({ canceled: false, filePaths: folders });
  }, [workspace, shared]);

  const button = (name: string) => page.getByRole('button', { name, exact: true });
  const log = page.getByRole('log', { name: 'Agent conversation' });
  await button('Add project').click();
  await page.getByRole('button', { name: /^Choose folders/ }).click();
  await page.getByRole('textbox', { name: 'Name', exact: true }).fill('Claude workspace');
  await button('Create project').click();
  await page.getByRole('heading', { name: 'Claude workspace', level: 1 }).waitFor();

  await button('New thread').click();
  await button('Model').getByText('Sonnet', { exact: true }).waitFor();
  await button('Model').click();
  // Its default is one of these, with no row of its own.
  assert.deepEqual(await modelRow(page, 'Claude Code').evaluateAll((options) => options.map((option) => option.textContent)), ['Sonnet', 'Haiku']);
  const search = page.getByRole('combobox', { name: 'Search agents or models' });
  await search.fill('claude code haiku');
  const results = page.getByRole('listbox', { name: 'Model' }).getByRole('option');
  await results.filter({ hasText: 'Haiku' }).waitFor();
  assert.equal(await results.count(), 1);
  await search.press('Enter');
  // Claude Code says which level the model it starts on uses, and no settings here name one for the others.
  await button('Model').getByText('Haiku', { exact: true }).waitFor();
  await button('Model').click();
  await button('Effort').click();
  assert.deepEqual(await page.getByRole('menuitemradio').allInnerTexts(), ['Low', 'Medium', 'High']);
  assert.equal(await page.getByRole('menuitemradio', { checked: true }).count(), 0);
  await page.keyboard.press('Escape');
  await page.keyboard.press('Escape');
  await chooseEffort(page, 'Medium');
  // The picker cross-fades, so the choice on its way out is briefly in the button too.
  await button('Model').locator('.picker-choice:not([aria-hidden="true"]) img[src*="claude"]').evaluate((image: HTMLImageElement) => image.decode());
  await page.getByRole('textbox', { name: 'Message' }).fill('workspace');
  await button('Send message').click();
  await log.getByText('Claude Code turn 1. Workspace: workspace, shared. Model: haiku. Effort: medium', { exact: true }).waitFor();
  await page.getByText('Response complete.', { exact: true }).waitFor();
  await page.getByRole('heading', { name: 'Multi-folder Workspace Setup', exact: true }).waitFor();
  assert.equal(await log.getByRole('article').count(), 1);
});

test('Claude access levels, plan approval and the size notice work in a thread', { timeout: 40_000 }, async (context) => {
  const { application, page, workspace } = await launchWorkbench(context, false, false, { claude: true });
  await application.evaluate(({ dialog }, folder) => {
    dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [folder] });
  }, workspace);
  const button = (name: string) => page.getByRole('button', { name, exact: true });
  const log = page.getByRole('log', { name: 'Agent conversation' });
  const access = page.getByRole('combobox', { name: 'Access', exact: true });
  const chooseAccess = async (name: string) => {
    await access.and(page.locator(':enabled')).click();
    await page.getByRole('option', { name: new RegExp('^' + name) }).click();
    await access.getByText(name, { exact: true }).waitFor();
  };
  const prompt = async (message: string) => {
    await page.getByRole('textbox', { name: 'Message' }).fill(message);
    await button('Send message').click();
  };

  await button('Add project').click();
  await page.getByRole('button', { name: /^Choose folders/ }).click();
  await page.getByRole('textbox', { name: 'Name', exact: true }).fill('Mode workspace');
  await button('Create project').click();
  await page.getByRole('heading', { name: 'Mode workspace', level: 1 }).waitFor();
  await button('New thread').click();
  await button('Model').getByText('Sonnet', { exact: true }).waitFor();
  await access.getByText('Ask', { exact: true }).waitFor();
  // Plan is a switch of its own: turning it on and off leaves the access level as it was.
  const planChip = button('Turn off Plan mode');
  await chooseAccess('Accept edits');
  await togglePlan(page);
  await planChip.waitFor();
  await access.getByText('Accept edits', { exact: true }).waitFor();
  await planChip.click();
  await planChip.waitFor({ state: 'detached' });
  await access.getByText('Accept edits', { exact: true }).waitFor();
  await chooseAccess('Ask');
  await togglePlan(page);
  await planChip.waitFor();

  // Each level has its own icon and color, and the chosen one is marked by its color, not a tick.
  await access.and(page.locator('[data-tone="neutral"]')).waitFor();
  await access.click();
  const rows = page.getByRole('option');
  assert.deepEqual(await rows.evaluateAll((elements) => elements.map((element) =>
    [element.getAttribute('data-tone'), element.querySelectorAll('svg').length])),
  [['neutral', 1], ['violet', 1], ['caution', 1], ['danger', 1]]);
  await page.keyboard.press('Escape');

  // A later model choice must not drop planning.
  await button('Model').click();
  await page.getByRole('option', { name: 'Haiku', exact: true }).click();
  await button('Model').getByText('Haiku', { exact: true }).waitFor();
  await planChip.waitFor();
  // It has no auto mode, so that level says it asks.
  await access.click();
  await page.getByRole('option', { name: /^Auto · asks/ }).waitFor();
  await page.keyboard.press('Escape');

  await prompt('approve plan');
  const card = page.getByRole('region', { name: 'Approval required' });
  // A plan is no permission: it opens above the message, which stays there to say what to change.
  const plan = page.getByRole('region', { name: 'Plan', exact: true });
  await plan.getByText('2 steps', { exact: true }).waitFor();
  await plan.getByRole('listitem').filter({ hasText: 'Second' }).waitFor();
  assert.equal(await card.count(), 0);
  await button('Start').and(page.locator(':not([aria-disabled="true"])')).waitFor();
  const message = page.getByRole('textbox', { name: 'Message' });
  await message.fill('Test it first');
  await button('Start').waitFor({ state: 'detached' });
  // Its shortcut starts nothing while a change is being written.
  await message.press('ControlOrMeta+Enter');
  await plan.waitFor();
  await button('Revise').waitFor();
  await message.press('Enter');
  await log.getByText(/Permission outcome: deny\. .*Test it first/).waitFor();
  await log.getByText('Test it first', { exact: true }).waitFor();
  assert.equal(await message.innerText(), '');
  await planChip.waitFor();

  await prompt('approve plan');
  await button('Start').and(page.locator(':not([aria-disabled="true"])')).waitFor();
  await message.press('ControlOrMeta+Enter');
  await log.getByText(/Permission outcome: exit-plan-default/).waitFor();
  await planChip.waitFor({ state: 'detached' });
  await access.getByText('Ask', { exact: true }).waitFor();
  // No level was chosen, so the running session names the one it uses.
  await button('Model').getByText('Low', { exact: true }).waitFor();

  // An edit inside the project is shown as its change, and can raise the thread to Accept edits.
  await prompt('approve edit');
  await card.getByRole('heading', { name: 'Edit this file?', exact: true }).waitFor();
  await card.getByLabel('Changes', { exact: true }).filter({ hasText: 'changed' }).waitFor();
  await card.getByRole('button', { name: 'Allow all edits', exact: true }).click();
  await log.getByText(/Edit outcome: allow/).waitFor();
  await access.getByText('Accept edits', { exact: true }).waitFor();
  await chooseAccess('Ask');

  await prompt('approve huge');
  await log.getByText('Request denied: too large to show', { exact: true }).waitFor();
  await log.getByText(/up to 64 KB, so it denied the request\. Nothing was run\./).waitFor();
  // At Accept edits, Yokai answers for an edit inside the project, so no card is needed at any size.
  await chooseAccess('Accept edits');
  await prompt('approve huge');
  await log.getByText(/Permission outcome: allow/).waitFor();
});

test('images and text files go with a message, from the picker, a paste or a drop', { timeout: 40_000 }, async (context) => {
  const { application, page, workspace } = await launchWorkbench(context, false, false, { claude: true });
  await application.evaluate(({ dialog }, folder) => {
    dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [folder] });
  }, workspace);
  const button = (name: string) => page.getByRole('button', { name, exact: true });
  const composer = page.getByRole('region', { name: 'Message composer' });
  const waiting = composer.getByRole('list', { name: 'Attachments' });
  const log = page.getByRole('log', { name: 'Agent conversation' });
  const pixel = await page.screenshot({ clip: { x: 60, y: 0, width: 220, height: 140 } });

  await button('Add project').click();
  await page.getByRole('button', { name: /^Choose folders/ }).click();
  await page.getByRole('textbox', { name: 'Name', exact: true }).fill('Attachment workspace');
  await button('Create project').click();
  await page.getByRole('heading', { name: 'Attachment workspace', level: 1 }).waitFor();
  await button('New thread').click();
  await button('Model').getByText('Sonnet', { exact: true }).waitFor();

  const clip = (await button('Add').locator('svg').boundingBox())!;
  const sendButton = (await button('Send message').boundingBox())!;
  assert.equal(clip.width, 16);
  // Both ends of the message's own line.
  assert.equal(clip.y + clip.height / 2, sendButton.y + sendButton.height / 2);

  // The menu's Attach files row opens the system picker.
  const chooser = page.waitForEvent('filechooser');
  await button('Add').click();
  await page.getByRole('menuitem', { name: 'Attach files', exact: true }).click();
  await chooser;

  // A message may be a file alone, from the new thread screen too.
  await composer.locator('input[type="file"]').setInputFiles({ name: 'shot.png', mimeType: 'image/png', buffer: pixel });
  await waiting.getByRole('img', { name: 'shot.png' }).waitFor();
  await button('Send message').click();
  await log.getByText(/Blocks: .*"type":"image","mimeType":"image\/png"/).waitFor();
  await log.getByRole('img', { name: 'shot.png' }).waitFor();
  assert.equal(await log.getByRole('img', { name: 'shot.png' }).evaluate((image: HTMLImageElement) => image.naturalWidth > 0), true);
  assert.equal(await button('Retry').count(), 0);
  assert.equal(await waiting.count(), 0);

  const offer = (event: 'paste' | 'drop', name: string, type: string, content: string) => page.getByRole('textbox', { name: 'Message' })
    .evaluate((node, file) => {
      const data = new DataTransfer();
      data.items.add(new File([file.content], file.name, { type: file.type }));
      node.dispatchEvent(file.event === 'paste'
        ? new ClipboardEvent('paste', { clipboardData: data, bubbles: true, cancelable: true })
        : new DragEvent('drop', { dataTransfer: data, bubbles: true, cancelable: true }));
    }, { event, name, type, content });
  await offer('drop', 'notes.md', 'text/markdown', '# Notes');
  await waiting.getByText('notes.md', { exact: true }).waitFor();
  // A file's remove button is inside its chip, at the size of any other.
  if (process.env.YOKAI_SCREENSHOTS) {
    // Past the box's own growth.
    await page.waitForTimeout(300);
    await page.screenshot({ path: `${process.env.YOKAI_SCREENSHOTS}/composer-attachments.png` });
  }
  assert.equal((await button('Remove notes.md').boundingBox())!.width, 28);
  await offer('paste', 'clip.mov', 'video/quicktime', 'x');
  await composer.getByRole('alert').getByText('clip.mov not attached', { exact: true }).waitFor();
  await offer('paste', 'extra.txt', 'text/plain', 'x');
  await button('Remove extra.txt').click();
  assert.equal(await waiting.getByRole('listitem').count(), 1);

  await page.getByRole('textbox', { name: 'Message' }).fill('Read this');
  await page.getByRole('textbox', { name: 'Message' }).press('Enter');
  await log.getByText(/Attached file notes\.md:\\n\\n# Notes/).waitFor();
  await log.getByRole('list', { name: 'Attachments' }).last().getByText('notes.md', { exact: true }).waitFor();

  // A picture too large for one agent message is redrawn smaller, not refused.
  const large = await page.getByRole('textbox', { name: 'Message' }).evaluate(async (node) => {
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = 1600;
    const paint = canvas.getContext('2d')!;
    const pixels = paint.createImageData(1600, 1600);
    for (let at = 0; at < pixels.data.length; at += 65536) crypto.getRandomValues(pixels.data.subarray(at, at + 65536));
    paint.putImageData(pixels, 0, 0);
    const blob = await new Promise<Blob>((resolve) => canvas.toBlob((made) => resolve(made!), 'image/png'));
    const data = new DataTransfer();
    data.items.add(new File([blob], 'large.png', { type: 'image/png' }));
    node.dispatchEvent(new ClipboardEvent('paste', { clipboardData: data, bubbles: true, cancelable: true }));
    return blob.size;
  });
  assert.ok(large > 2_621_440);
  await waiting.getByRole('img', { name: 'large.png' }).waitFor();
  assert.match((await waiting.getByRole('listitem').getAttribute('title'))!, /large\.png · (\d+ KB|[12]\.\d MB)$/);
  await button('Send message').click();
  await log.getByRole('img', { name: 'large.png' }).waitFor();
  await log.getByText(/Blocks: .*"mimeType":"image\/jpeg"/).waitFor();
});

test('Summary shows the context and cost the agent reports', { timeout: 40_000 }, async (context) => {
  const { application, page, workspace } = await launchWorkbench(context, false, false, { claude: true });
  await application.evaluate(({ dialog }, folder) => {
    dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [folder] });
  }, workspace);
  const button = (name: string) => page.getByRole('button', { name, exact: true });

  await button('Add project').click();
  await page.getByRole('button', { name: /^Choose folders/ }).click();
  await page.getByRole('textbox', { name: 'Name', exact: true }).fill('Meter workspace');
  await button('Create project').click();
  await page.getByRole('heading', { name: 'Meter workspace', level: 1 }).waitFor();
  await button('New thread').click();
  await button('Model').getByText('Sonnet', { exact: true }).waitFor();
  await page.getByRole('textbox', { name: 'Message' }).fill('usage');
  await button('Send message').click();
  await page.getByRole('log', { name: 'Agent conversation' }).getByText(/Counted\./).waitFor();

  // The circle under the composer says what is used, and opens the rest of what runs out.
  await button('Context 35% used').click();
  const popover = page.getByRole('dialog', { name: 'Usage', exact: true });
  await popover.getByText('70K of 200K', { exact: true }).waitFor();
  assert.equal(await popover.getByRole('progressbar', { name: 'Context used' }).getAttribute('aria-valuenow'), '35');
  assert.equal(await popover.getByRole('progressbar', { name: '5-hour limit used' }).getAttribute('aria-valuenow'), '25');
  assert.equal(await popover.getByRole('progressbar', { name: 'Weekly limit used' }).getAttribute('aria-valuenow'), '12');
  await capture(page, 'usage-popover.png');
  await page.keyboard.press('Escape');
  await popover.waitFor({ state: 'hidden' });
  await page.waitForFunction(() => document.activeElement?.getAttribute('aria-label') === 'Context 35% used');
  await button('Context 35% used').click();
  await popover.getByRole('button', { name: 'Context breakdown' }).click();
  const usage = page.getByRole('region', { name: 'Usage', exact: true });
  await usage.getByRole('button', { name: 'Context 70K of 200K 35% used' }).waitFor();
  await usage.getByRole('img', { name: 'Context: Messages 55K, System tools 12K, System prompt 3K, Kept for compaction 20K, Free 110K' }).waitFor();
  await usage.getByRole('definition').getByText('55K', { exact: true }).hover();
  await usage.getByRole('button', { name: 'Context Messages 55K 35% used' }).waitFor();
  await page.mouse.move(0, 0);
  assert.equal(await usage.getByRole('progressbar', { name: '5-hour limit used' }).getAttribute('aria-valuenow'), '25');
  await capture(page, 'usage-breakdown.png');
  await usage.getByTitle('By Claude Code’s count').getByText('$0.42, by Claude Code’s count', { exact: true }).waitFor();

  // Nearly full is the circle's to say, and a plan limit the Summary button's while the card is shut.
  await page.getByRole('textbox', { name: 'Message' }).fill('fill context');
  await button('Send message').click();
  await button('Context 88% used').waitFor();
  await button('Summary').click();
  await button('Summary').waitFor();
  await page.getByRole('textbox', { name: 'Message' }).fill('use limit');
  await button('Send message').click();
  const warning = page.getByText(/^87% of Claude Code’s 5-hour limit is used\. It resets .+\.$/);
  await warning.waitFor();
  await button('Summary, 5-hour limit 87% used').waitFor();
  await capture(page, 'usage-limit-near.png');
  await button('Dismiss').click();
  await warning.waitFor({ state: 'hidden' });

  // Reached is said even after that, and offers another agent. The draft stays.
  await page.getByRole('textbox', { name: 'Message' }).fill('reach limit');
  await button('Send message').click();
  await page.getByRole('alert').getByText(/^You have reached Claude Code’s 5-hour limit\./).waitFor();
  await page.getByRole('textbox', { name: 'Message' }).fill('Kept');
  await capture(page, 'usage-limit-reached.png');
  await button('Switch agent').click();
  await page.getByRole('dialog', { name: 'Model' }).waitFor();
  await page.keyboard.press('Escape');
  assert.equal(await page.getByRole('textbox', { name: 'Message' }).textContent(), 'Kept');
});

test('Claude questions are answered or skipped from the card and kept in the reply', { timeout: 40_000 }, async (context) => {
  const { application, page, workspace } = await launchWorkbench(context, false, false, { claude: true });
  await application.evaluate(({ dialog }, folder) => {
    dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [folder] });
  }, workspace);
  const button = (name: string) => page.getByRole('button', { name, exact: true });
  const log = page.getByRole('log', { name: 'Agent conversation' });
  const card = page.getByRole('region', { name: 'Question' });
  const prompt = async (message: string) => {
    await page.getByRole('textbox', { name: 'Message' }).fill(message);
    await button('Send message').click();
  };

  await button('Add project').click();
  await page.getByRole('button', { name: /^Choose folders/ }).click();
  await page.getByRole('textbox', { name: 'Name', exact: true }).fill('Question workspace');
  await button('Create project').click();
  await page.getByRole('heading', { name: 'Question workspace', level: 1 }).waitFor();
  await button('New thread').click();
  await button('Model').getByText('Sonnet', { exact: true }).waitFor();

  await prompt('ask');
  await card.getByRole('heading', { name: 'Which storage?', exact: true }).waitFor();
  await card.getByText('Claude Code has a question', { exact: true }).waitFor();
  await card.getByText('1 of 2', { exact: true }).waitFor();
  assert.equal(await card.getByRole('button', { name: 'Next', exact: true }).isDisabled(), true);
  // A digit picks the option beside it, once a key meant for the message can no longer be one.
  await card.getByRole('button', { name: 'Skip', exact: true, disabled: false }).waitFor();
  await card.getByRole('radio', { name: /SQLite/ }).click();
  await page.keyboard.press('2');
  assert.equal(await card.getByRole('radio', { name: /SQLite/ }).getAttribute('aria-checked'), 'false');
  await card.getByRole('radio', { name: /SQLite/ }).click();
  await card.getByRole('button', { name: 'Next', exact: true }).click();
  await card.getByRole('checkbox', { name: /Models/ }).click();
  await card.getByRole('checkbox', { name: /Commands/ }).click();
  await card.getByRole('button', { name: 'Back', exact: true }).click();
  assert.equal(await card.getByRole('radio', { name: /SQLite/ }).getAttribute('aria-checked'), 'true');
  // Typing an answer replaces a single pick.
  await card.getByRole('textbox', { name: 'Other' }).fill('A flat file');
  assert.equal(await card.getByRole('radio', { name: /SQLite/ }).getAttribute('aria-checked'), 'false');
  await card.getByRole('button', { name: 'Next', exact: true }).click();
  await card.getByRole('button', { name: 'Send answers', exact: true }).click();
  await log.getByText(/"Which storage\?":"A flat file","What should be cached\?":"Models, Commands"/).waitFor();
  await log.getByText('You answered', { exact: true }).waitFor();
  await log.getByText('Models, Commands', { exact: true }).waitFor();

  await prompt('ask');
  await card.getByRole('button', { name: 'Skip', exact: true, disabled: false }).waitFor();
  await card.getByRole('radio', { name: /SQLite/ }).press('Escape');
  await log.getByText('You skipped. Claude carries on without an answer.', { exact: true }).waitFor();

  await prompt('ask twins');
  await log.getByText('Claude Code asked questions Yokai can’t show in full, so Yokai declined them.', { exact: true }).waitFor();
});
