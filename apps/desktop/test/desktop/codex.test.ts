import assert from 'node:assert/strict';
import { mkdir, rename, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { test } from 'node:test';
import { launchWorkbench, chooseEffort, sidePane } from './workbench';

test('only Grok Build reuses cached models while Codex checks the signed-in account after restart', { timeout: 30_000 }, async (context) => {
  const { page, profile, relaunch } = await launchWorkbench(context, true, true);
  async function openModels(target: typeof page) {
    await target.getByRole('button', { name: 'New thread', exact: true }).click();
    await target.getByRole('button', { name: 'Model', exact: true }).click();
  }
  async function expectModel(target: typeof page, provider: 'Grok Build' | 'Codex', model: string) {
    await target.getByRole('tab', { name: provider, exact: true }).click();
    await target.getByRole('option', { name: model, exact: true }).waitFor();
  }

  await openModels(page);
  await expectModel(page, 'Grok Build', 'Standard');
  await expectModel(page, 'Codex', 'Standard');

  const gate = path.join(profile, '.defer-catalogs');
  await writeFile(gate, '');
  await writeFile(path.join(profile, '.updated-catalogs'), '');
  const restored = await relaunch();
  await openModels(restored);
  await expectModel(restored, 'Grok Build', 'Standard');
  await restored.getByRole('tab', { name: 'Codex', exact: true }).click();
  assert.equal(await restored.getByRole('option', { name: 'Standard', exact: true }).count(), 0);
  // The default is there to use before the list is.
  await restored.getByRole('option', { name: 'Codex default', exact: true }).click();
  await restored.getByRole('dialog', { name: 'Model', exact: true }).waitFor({ state: 'hidden' });
  await restored.getByRole('button', { name: 'Model', exact: true }).getByText('Codex default', { exact: true }).waitFor();
  await rm(gate);
  await restored.getByRole('button', { name: 'Model', exact: true }).click();
  await expectModel(restored, 'Codex', 'Updated Standard');
  await expectModel(restored, 'Grok Build', 'Updated Standard');
});

test('Codex excludes hidden models and uses the account default before the first prompt', { timeout: 30_000 }, async (context) => {
  const { application, page, workspace } = await launchWorkbench(context, false, true);
  await application.evaluate(({ dialog }, folder) => {
    dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [folder] });
  }, workspace);
  const button = (name: string) => page.getByRole('button', { name, exact: true });
  await button('Add project').click();
  await page.getByRole('button', { name: /^Choose folders/ }).click();
  await page.getByRole('textbox', { name: 'Name', exact: true }).fill('Model workspace');
  await button('Create project').click();
  await page.getByRole('heading', { name: 'Model workspace', level: 1 }).waitFor();
  await button('New thread').click();
  const checkModels = async () => {
    await button('Model').getByText('Standard', { exact: true }).waitFor();
    await button('Model').click();
    await page.getByRole('option', { name: 'Fast', exact: true }).waitFor();
    assert.equal(await page.getByRole('option', { name: 'Unavailable model' }).count(), 0);
    await page.keyboard.press('Escape');
  };
  await checkModels();
  await page.getByRole('textbox', { name: 'Message' }).fill('model');
  await button('Send message').click();
  await page.getByRole('log').getByText(/Codex turn 1. Model: standard/).waitFor();
  await checkModels();
});

test('Codex child approvals and background command controls stay scoped after the reply', { timeout: 30_000 }, async (context) => {
  const { application, page, workspace } = await launchWorkbench(context, false, true);
  await application.evaluate(({ dialog }, folder) => {
    dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [folder] });
  }, workspace);
  const button = (name: string) => page.getByRole('button', { name, exact: true });
  await button('New thread').click();
  await page.getByRole('textbox', { name: 'Message' }).fill('delegate');
  await button('Send message').click();
  const childCard = page.getByRole('region', { name: 'Approval required' });
  await childCard.getByRole('heading', { name: 'Run this command?', exact: true }).waitFor();
  await childCard.getByText('Subagent Explorer', { exact: true }).waitFor();
  await childCard.getByLabel('Command', { exact: true }).filter({ hasText: 'cat notes' }).waitFor();
  const dock = page.getByRole('region', { name: 'Agent activity' });
  await dock.getByText('Explorer', { exact: true }).click();
  await dock.getByText('Reading notes').waitFor();
  await button('Deny').click();
  const log = page.getByRole('log', { name: 'Agent conversation' });
  await log.getByText(/Delegation done/).waitFor();
  await dock.getByText('Child result deny').waitFor();
  await dock.getByText('Completed', { exact: true }).waitFor();
  assert.equal(await log.getByText(/Child result/).count(), 0);
  assert.equal(await dock.getByText('Unrelated task').count(), 0);
  await dock.getByText('preview server', { exact: true }).click();
  await dock.getByText('ready on localhost').waitFor();
  await dock.getByText('Started by Explorer').waitFor();
  await button('Stop preview server').click();
  await dock.getByText('Stopped', { exact: true }).waitFor();
  assert.equal(await button('Stop preview server').count(), 0);
  assert.equal(await button('Stop response').count(), 0);
});

test('Codex opens the Subagents tab for a subagent it reuses', { timeout: 30_000 }, async (context) => {
  const { application, page, workspace } = await launchWorkbench(context, false, true);
  await application.evaluate(({ dialog }, folder) => {
    dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [folder] });
  }, workspace);
  await page.getByRole('button', { name: 'New thread', exact: true }).click();
  await page.getByRole('textbox', { name: 'Message' }).fill('leave child');
  await page.getByRole('button', { name: 'Send message', exact: true }).click();
  const cards = page.getByRole('region', { name: 'Agent activity' }).getByText('Later result');
  await cards.waitFor();
  await page.getByRole('textbox', { name: 'Message' }).fill('reuse child');
  await page.getByRole('button', { name: 'Send message', exact: true }).click();
  await cards.nth(1).waitFor();
});

test('Codex applies the chosen access level and steers only the running turn', { timeout: 30_000 }, async (context) => {
  const { application, page, workspace } = await launchWorkbench(context, false, true);
  await application.evaluate(({ dialog }, folder) => {
    dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [folder] });
  }, workspace);
  const button = (name: string) => page.getByRole('button', { name, exact: true });
  const log = page.getByRole('log', { name: 'Agent conversation' });
  const input = page.getByRole('textbox', { name: 'Message' });
  const access = page.getByRole('combobox', { name: 'Access', exact: true });
  await button('Add project').click();
  await page.getByRole('button', { name: /^Choose folders/ }).click();
  await page.getByRole('textbox', { name: 'Name', exact: true }).fill('Steering workspace');
  await button('Create project').click();
  await page.getByRole('heading', { name: 'Steering workspace', level: 1 }).waitFor();
  await button('New thread').click();
  await access.getByText('Ask', { exact: true }).waitFor();
  await access.click();
  await page.getByRole('option', { name: /^Full access/ }).waitFor();
  assert.equal(await page.getByRole('option').count(), 4);
  await page.getByRole('option', { name: /^Ask/ }).click();
  await input.fill('show mode');
  await button('Send message').click();
  await log.getByText(/Active mode is workspace-write/).waitFor();

  // The `+` menu keeps each row on one line. The access level has a control of its own.
  await button('Add').and(page.locator(':enabled')).click();
  assert.equal(await page.getByRole('menuitem', { name: /^Access/ }).count(), 0);
  for (const row of [page.getByRole('menuitem', { name: 'Attach files' }), page.getByRole('menuitemcheckbox', { name: 'Plan mode' })]) {
    // Its layout height, which the opening animation does not scale.
    assert.equal(await row.evaluate((element) => (element as HTMLElement).offsetHeight), 28);
  }
  await page.keyboard.press('Escape');
  await access.click();
  await page.getByRole('option', { name: /^Auto/ }).click();
  await access.getByText('Auto', { exact: true }).waitFor();
  await input.fill('stop');
  await button('Send message').click();
  await log.getByText(/Codex turn 2/).waitFor();
  assert.ok(await access.isDisabled());
  const steer = button('Steer');
  const stop = button('Stop response');
  await stop.waitFor();
  // Stop stands alone until there is something to send.
  assert.equal(await steer.count(), 0);
  assert.equal(await button('Send message').count(), 0);
  await input.fill('First line');
  await input.press('Shift+Enter');
  await input.pressSequentially('Second line');
  assert.equal(await input.innerText(), 'First line\nSecond line');
  await steer.waitFor();
  // Whatever the width, the controls stay one line under the message, below the row of buttons that two lines of text get.
  for (const width of [1180, 460]) {
    await page.setViewportSize({ width, height: 770 });
    const field = (await input.boundingBox())!;
    const line = async (controls: (typeof stop)[], placed: (box: { x: number; y: number; width: number; height: number }) => boolean) => {
      const centers = [];
      for (const control of controls) {
        const box = (await control.boundingBox())!;
        assert.ok(placed(box) && box.x + box.width <= width);
        centers.push(box.y + box.height / 2);
      }
      assert.ok(Math.max(...centers) - Math.min(...centers) <= 1);
    };
    await line([access, page.getByRole('button', { name: /^Where it runs: / })], (box) => box.y >= field.y + field.height);
    const buttons = (await button('Add').boundingBox())!;
    await line([button('Add'), stop, steer], (box) => box.y >= field.y + field.height);
    await line([access], (box) => box.y >= buttons.y + buttons.height);
  }
  await page.setViewportSize({ width: 1180, height: 770 });
  await input.fill('too late');
  await input.press('Enter');
  await page.getByText(/Codex cannot take instructions now/).waitFor();
  assert.equal(await input.innerText(), 'too late');
  await input.fill('Focus on the README');
  await input.press('Enter');
  await log.getByText(/Adjusted in auto-review mode/).waitFor();
  await log.getByText('Steered', { exact: true }).waitFor();
  await log.getByText('Focus on the README', { exact: true }).waitFor();
  assert.equal(await log.getByRole('article').count(), 2);
  assert.equal(await input.innerText(), '');
  await input.fill('stop');
  await button('Send message').click();
  await stop.waitFor();
  await input.fill('hold');
  await input.press('Enter');
  await button('Stop response').click();
  await log.getByText('Response stopped.').waitFor();
  assert.equal(await input.innerText(), 'hold');
});

test('Codex plans read-only, accepts revisions and implements at the chosen access level', { timeout: 35_000 }, async (context) => {
  const { application, page, workspace, relaunch } = await launchWorkbench(context, false, true);
  await application.evaluate(({ dialog }, folder) => {
    dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [folder] });
  }, workspace);
  const button = (name: string) => page.getByRole('button', { name, exact: true });
  const input = page.getByRole('textbox', { name: 'Message' });
  // Plan mode is a row of the slash menu. Reading or flipping it leaves the draft as it was.
  const planning = async (flip = false) => {
    const draft = await input.innerText();
    await input.fill('/');
    const row = page.getByRole('option', { name: /^Plan mode/ });
    await row.waitFor();
    const on = /\bOn$/.test((await row.innerText()).trim());
    if (flip) await row.click();
    await input.fill(draft);
    return on;
  };
  await button('New thread').click();
  await page.getByRole('combobox', { name: 'Access', exact: true }).click();
  await page.getByRole('option', { name: /^Full access/ }).click();
  assert.equal(await button('Plan mode').count(), 0);
  assert.equal(await planning(), false);
  await planning(true);
  assert.equal(await planning(), true);
  await input.fill('design');
  await button('Send message').click();
  await button('Implement plan').waitFor();
  const plans = page.getByRole('region', { name: 'Proposed plan' });
  await plans.getByText('schema', { exact: true }).waitFor();
  assert.doesNotMatch(await plans.innerText(), /Draft preview/);
  await button('Request changes').click();
  assert.equal(await planning(), true);
  assert.ok(await input.evaluate((node) => document.activeElement === node));
  await input.fill('revise');
  await input.press('Enter');
  await plans.getByText('Revised steps').waitFor();
  await input.fill('Unsent draft');
  await button('Implement plan').click();
  // The thread's row quotes the reply too, so this looks in the conversation.
  await page.getByRole('log').getByText('Implementation using danger-full-access').waitFor();
  assert.equal(await input.innerText(), 'Unsent draft');
  assert.equal(await planning(), false);
  assert.equal(await button('Implement plan').count(), 0);
  const restored = await relaunch();
  await restored.getByRole('region', { name: 'Proposed plan' }).getByText('Revised steps').waitFor();
  // Full access does not survive a restart.
  await restored.getByRole('combobox', { name: 'Access', exact: true }).getByText('Ask', { exact: true }).waitFor();
});

test('Codex shows only the latest turn patch and restores its line numbers after restart', { timeout: 35_000 }, async (context) => {
  const { application, page, workspace, relaunch } = await launchWorkbench(context, false, true);
  await application.evaluate(({ dialog }, folder) => {
    dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [folder] });
  }, workspace);
  await page.getByRole('button', { name: 'New thread', exact: true }).click();
  await page.getByRole('textbox', { name: 'Message' }).fill('turn patch');
  await page.getByRole('button', { name: 'Send message' }).click();
  const check = async (window: typeof page) => {
    const card = window.getByRole('log').getByRole('region', { name: 'Changed files' });
    await card.getByText('1 file changed').waitFor();
    assert.doesNotMatch(await card.innerText(), /transient/);
    await card.getByRole('button', { name: 'View changes', exact: true }).press('Enter');
    const patch = sidePane(window).getByRole('region', { name: 'Changes', exact: true }).locator('[data-file="demo.ts"]');
    await patch.getByText('final version', { exact: true }).waitFor();
    assert.match(await patch.innerText(), /43/);
    assert.match(await patch.innerText(), /before/);
  };
  await check(page);
  const restored = await relaunch();
  await check(restored);
  // An older reply opens its own changes, not the latest turn's.
  await restored.getByRole('textbox', { name: 'Message' }).fill('turn patch');
  await restored.getByRole('button', { name: 'Send message' }).click();
  const view = restored.getByRole('log').getByRole('button', { name: 'View changes', exact: true });
  await view.nth(1).waitFor();
  await view.first().press('Enter');
  await sidePane(restored).getByRole('button', { name: 'Changes shown: Earlier turn' }).waitFor();
  await view.nth(1).press('Enter');
  await sidePane(restored).getByRole('button', { name: 'Changes shown: Last turn' }).waitFor();
});

test('Codex forks at the selected reply, keeps the original draft and resumes the fork', { timeout: 35_000 }, async (context) => {
  const { application, page, workspace, relaunch } = await launchWorkbench(context, false, true);
  await application.evaluate(({ dialog }, folder) => {
    dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [folder] });
  }, workspace);
  const button = (name: string) => page.getByRole('button', { name, exact: true });
  const input = page.getByRole('textbox', { name: 'Message' });
  const log = page.getByRole('log', { name: 'Agent conversation' });
  const fork = button('Fork conversation');
  await button('New thread').click();
  await input.fill('First question');
  await button('Send message').click();
  await fork.waitFor();
  await input.fill('Second question');
  await button('Send message').click();
  await fork.nth(1).waitFor();
  await input.fill('Original draft');
  const links = page.getByRole('group', { name: 'No project', exact: true }).getByRole('link');
  const original = await links.first().getAttribute('href');
  assert.ok(original);
  await page.setViewportSize({ width: 600, height: 750 });
  await fork.first().press('Enter');
  await page.getByRole('heading', { name: /^Fork · / }).waitFor();
  await input.and(page.locator(':focus')).waitFor();
  assert.equal(await input.innerText(), '');
  assert.equal(await log.getByRole('article').count(), 1);
  await log.getByText('First question').waitFor();
  await log.getByText('Codex turn 1.').waitFor();
  assert.equal(await log.getByText('Second question').count(), 0);
  await input.fill('identify');
  await input.press('Enter');
  await log.getByText(/fork-thread workspace-write/).waitFor();
  await page.setViewportSize({ width: 1180, height: 770 });
  await page.locator('a[href="' + original + '"]').click();
  await log.getByText('Second question').waitFor();
  assert.equal(await input.innerText(), 'Original draft');
  assert.equal(await log.getByText(/fork-thread/).count(), 0);
  await page.getByRole('link', { name: /^Fork · / }).click();
  await log.getByText(/fork-thread workspace-write/).waitFor();
  const restored = await relaunch();
  await restored.getByRole('button', { name: 'Fork conversation' }).nth(1).waitFor();
  await restored.getByRole('textbox', { name: 'Message' }).fill('identify');
  await restored.getByRole('button', { name: 'Send message' }).click();
  await restored.getByRole('log').getByText(/fork-thread workspace-write/).nth(1).waitFor();
});

test('Codex resumes a multi-folder project after restart and supports turn controls', { timeout: 45_000 }, async (context) => {
  const { application, page, workspace, relaunch } = await launchWorkbench(context, true, true);
  const shared = path.join(workspace, 'shared');
  await mkdir(shared);
  await application.evaluate(({ dialog }, folders) => {
    dialog.showOpenDialog = async () => ({ canceled: false, filePaths: folders });
  }, [workspace, shared]);

  const button = (name: string) => page.getByRole('button', { name, exact: true });
  const model = page.getByRole('button', { name: 'Model', exact: true });
  const log = page.getByRole('log', { name: 'Agent conversation' });
  async function prompt(message: string) {
    await page.getByRole('textbox', { name: 'Message' }).fill(message);
    await button('Send message').click();
  }

  await button('Add project').click();
  await page.getByRole('button', { name: /^Choose folders/ }).click();
  await page.getByRole('textbox', { name: 'Name', exact: true }).fill('Codex workspace');
  await button('Create project').click();
  await page.getByRole('heading', { name: 'Codex workspace', level: 1 }).waitFor();
  await button('New thread').click();
  await model.click();
  const search = page.getByRole('combobox', { name: 'Search agents or models' });
  await page.getByRole('tab', { name: 'Codex', exact: true }).click();
  await page.getByRole('option', { name: 'Standard', exact: true }).waitFor();
  await page.getByRole('tab', { name: 'Grok Build', exact: true }).click();
  await search.fill('codex standard');
  await page.getByRole('tablist', { name: 'Agents' }).waitFor({ state: 'hidden' });
  assert.equal(await page.getByRole('tab', { name: 'Grok Build', exact: true, includeHidden: true }).getAttribute('aria-selected'), 'true');
  await page.getByRole('option').filter({ hasText: 'Standard' }).waitFor();
  assert.equal(await page.getByRole('option').count(), 1);
  const deferSettings = path.join(workspace, '.defer-model-settings');
  await writeFile(deferSettings, '');
  await search.press('Enter');
  const effort = page.getByRole('slider', { name: 'Effort', exact: true });
  const contextLength = page.getByRole('radiogroup', { name: 'Context length', exact: true });
  const focusedEffort = effort.and(page.locator(':focus'));
  await focusedEffort.waitFor();
  const modelDialog = page.getByRole('dialog', { name: 'Model', exact: true });
  // The agent answers nothing while the marker is there, so every setting has to come from the list already loaded.
  assert.equal(await modelDialog.locator('[aria-busy="true"]').count(), 0);
  assert.doesNotMatch(await modelDialog.innerText(), /loading|checking/i);
  await chooseEffort(effort, 'High');
  assert.equal(await contextLength.count(), 0);
  await button('Use model').and(page.locator(':enabled')).press('Enter');
  await model.getByText('High', { exact: true }).waitFor();
  await rm(deferSettings);
  await model.and(page.locator(':focus')).waitFor();
  await model.locator('img[src*="codex"]').evaluate((image: HTMLImageElement) => image.decode());
  await prompt('workspace');
  await log.getByText(/Codex turn 1\. Workspace: workspace, shared\. Model: standard\. Effort: high/).waitFor();

  await model.and(page.locator(':enabled')).click();
  await page.getByRole('option', { name: 'Fast', exact: true }).click();
  await focusedEffort.waitFor();
  await effort.press('End');
  assert.notEqual(await effort.getAttribute('aria-valuetext'), 'High');
  await button('Use model').and(page.locator(':enabled')).waitFor();
  await page.keyboard.press('Escape');
  await model.getByText('Standard', { exact: true }).waitFor();
  await writeFile(deferSettings, '');
  await model.click();
  await page.getByRole('option', { name: 'Fast', exact: true }).click();
  await focusedEffort.waitFor();
  assert.equal(await modelDialog.locator('[aria-busy="true"]').count(), 0);
  await rm(deferSettings);
  await chooseEffort(effort, 'Medium');
  await button('Use model').press('Enter');
  await model.getByText('Fast', { exact: true }).waitFor();
  await model.getByText('Medium', { exact: true }).waitFor();
  await prompt('model');
  await log.getByText(/Codex turn 2\. Model: fast\. Effort: medium/).waitFor();
  await prompt('approve');
  await button('Deny').click();
  await log.getByText(/Codex turn 3\. Permission outcome: deny/).waitFor();
  await prompt('stop');
  await log.getByText('Codex turn 4.', { exact: true }).waitFor();
  await button('Stop response').click();
  await log.getByText('Response stopped.', { exact: true }).waitFor();

  // The thread reopens and reconnects at launch, so the folder is gone before then.
  const moved = shared + '-moved';
  await rename(shared, moved);
  const restored = await relaunch();
  await restored.getByRole('alert').filter({ hasText: /Couldn’t reconnect.*folder/i }).waitFor();
  const message = restored.getByRole('textbox', { name: 'Message' });
  await message.fill('check resumed context');
  assert.equal(await restored.getByRole('button', { name: 'Send message' }).isDisabled(), true);
  await rename(moved, shared);
  const words = (await restored.getByText(/^Couldn’t reconnect/).boundingBox())!;
  const first = (await restored.getByRole('button', { name: 'Continue from transcript', exact: true }).boundingBox())!;
  assert.ok(Math.abs(first.x - words.x) < 1 && first.y >= words.y + words.height, 'the ways on are under the words');
  await restored.getByRole('button', { name: 'Retry connection', exact: true }).press('Enter');
  await message.and(restored.locator(':focus')).waitFor();
  assert.equal(await message.innerText(), 'check resumed context');
  const restoredModel = restored.getByRole('button', { name: 'Model', exact: true });
  await restoredModel.getByText('Fast', { exact: true }).waitFor();
  await restoredModel.getByText('Medium', { exact: true }).waitFor();
  await restored.getByRole('button', { name: 'Send message', exact: true }).click();
  const history = restored.getByRole('log', { name: 'Agent conversation' });
  await history.getByText(/Resumed: true\. Roots: shared/).waitFor();
  assert.equal(await history.getByRole('article').count(), 5);
});

test('Codex tool calls read as short rows with their output and formatted reasoning', { timeout: 40_000 }, async (context) => {
  const { application, page, workspace } = await launchWorkbench(context, false, true);
  await application.evaluate(({ dialog }, folder) => {
    dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [folder] });
  }, workspace);
  await page.getByRole('button', { name: 'New thread', exact: true }).and(page.locator(':enabled')).press('Enter');
  await page.getByRole('textbox', { name: 'Message' }).fill('codex tools');
  await page.getByRole('button', { name: 'Send message' }).click();
  const log = page.getByRole('log', { name: 'Agent conversation' });
  await page.getByRole('status').filter({ hasText: 'Response complete.' }).waitFor({ state: 'attached' });
  await log.locator('[data-turn-summary]').click();
  const tools = log.getByRole('region', { name: 'Tool calls' });

  // What Codex only looked at is one row, which opens to each call in the same words as any agent's.
  await tools.getByRole('button', { name: /^Read sample\.txt, searched 2 times, listed 1 folder/ }).press('Enter');
  await tools.getByText('Listed', { exact: true }).waitFor();
  assert.equal(await tools.getByText('exec_command').count(), 0);
  const reasoning = tools.locator('strong', { hasText: 'Checking hidden symlinks' });
  await reasoning.waitFor();
  assert.equal(await tools.getByText('**', { exact: false }).count(), 0);

  await tools.getByRole('button', { name: /pnpm test/ }).press('Enter');
  assert.equal((await tools.getByLabel('Command output', { exact: true }).textContent())?.trim(),
    'line 1 of pnpm test\nline 2 of pnpm test');
  await tools.getByRole('button', { name: /^Searched for alpha in src/ }).press('Enter');
  await tools.getByLabel('Output', { exact: true }).getByText('src/a.ts:1:alpha').waitFor();
});

test('Codex shows what is used of its plan, and its context by how it was counted', { timeout: 40_000 }, async (context) => {
  const { application, page, workspace } = await launchWorkbench(context, false, true);
  await application.evaluate(({ dialog }, folder) => {
    dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [folder] });
  }, workspace);
  const button = (name: string) => page.getByRole('button', { name, exact: true });
  await button('Add project').click();
  await page.getByRole('button', { name: /^Choose folders/ }).click();
  await page.getByRole('textbox', { name: 'Name', exact: true }).fill('Usage workspace');
  await button('Create project').click();
  await page.getByRole('heading', { name: 'Usage workspace', level: 1 }).waitFor();
  await button('New thread').click();
  await page.getByRole('textbox', { name: 'Message' }).fill('usage');
  await button('Send message').click();
  await button('Context 40% used').click();
  const popover = page.getByRole('dialog', { name: 'Usage', exact: true });
  await popover.getByRole('progressbar', { name: '5-hour limit used' }).waitFor();
  assert.equal(await popover.getByRole('progressbar', { name: '5-hour limit used' }).getAttribute('aria-valuenow'), '7');
  assert.equal(await popover.getByRole('progressbar', { name: 'Weekly limit used' }).getAttribute('aria-valuenow'), '22');
  await page.keyboard.press('Escape');

  // Over the chat the breakdown waits to be asked for. Once the side pane shuts the chat makes room, and it is there.
  await button('Summary').click();
  const breakdown = page.getByRole('region', { name: 'Usage', exact: true });
  await breakdown.getByRole('button', { name: 'Usage: Context 40% used', expanded: false }).click();
  await breakdown.getByRole('button', { name: /^Context/, expanded: false }).waitFor();
  await page.keyboard.press('Meta+Alt+B');
  await breakdown.getByRole('button', { name: /^Context/, expanded: true }).waitFor();
  for (const part of ['Cached input', 'New input', 'Output', 'Free']) await breakdown.getByRole('term').getByText(part, { exact: true }).waitFor();
});
