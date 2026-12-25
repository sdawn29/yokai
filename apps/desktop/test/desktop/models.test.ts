import assert from 'node:assert/strict';
import { mkdir, readdir, realpath } from 'node:fs/promises';
import path from 'node:path';
import { test } from 'node:test';
import { launchWorkbench, chooseEffort } from './workbench';

test('an idle thread switches agents and keeps its workspace, transcript, and turn ownership', { timeout: 45_000 }, async (context) => {
  const { application, page } = await launchWorkbench(context, true, true);
  // A thread with no project has a folder of its own, so nothing is asked for.
  await application.evaluate(({ dialog }) => {
    dialog.showOpenDialog = async () => { throw new Error('Expected no folder dialog'); };
  });
  const button = (name: string) => page.getByRole('button', { name, exact: true });
  const log = page.getByRole('log', { name: 'Agent conversation' });
  const composer = page.getByRole('textbox', { name: 'Message' });
  async function choose(agent: string, model: string) {
    await button('Model').click();
    await page.getByRole('tab', { name: agent, exact: true }).click();
    await page.getByRole('option', { name: model, exact: true }).click();
    await button('Model').getByText(model, { exact: true }).waitFor();
  }
  async function send(prompt: string) {
    await composer.fill(prompt);
    await button('Send message').click();
  }

  await button('New thread').click();
  await choose('Mock', 'Mock agent');
  await send('Keep this reply');
  await log.getByText(/Prompt: Keep this reply/).waitFor();
  await page.getByText('Response complete.', { exact: true }).waitFor();
  const threadUrl = page.url();

  await composer.fill('workspace');
  await button('Model').click();
  await page.getByRole('tab', { name: 'Codex', exact: true }).click();
  await page.getByText('Switching agent starts a fresh session.', { exact: true }).waitFor();
  await page.getByRole('option', { name: 'Fast', exact: true }).click();
  await chooseEffort(page.getByRole('slider', { name: 'Effort', exact: true }), 'Medium');
  await button('Use model').and(page.locator(':enabled')).press('Enter');
  await page.getByText(/Codex will answer the next message in a fresh agent session/).waitFor();
  assert.equal(await composer.innerText(), 'workspace');
  await button('Send message').click();
  const reply = log.getByText(/Codex turn 1\. Workspace: \d{4}-\d{2}-\d{2}-\w+\. Model: fast\. Effort: medium/);
  await reply.waitFor();
  const folder = /Workspace: ([\w-]+)/.exec(await reply.innerText())![1]!;
  await page.getByText('Response complete.', { exact: true }).waitFor();
  await send('approve');
  await button('Allow once').waitFor();
  assert.equal(await button('Model').isDisabled(), true);
  await button('Deny').click();
  await log.getByText(/Permission outcome: deny/).waitFor();
  await page.getByText('Response complete.', { exact: true }).waitFor();

  await choose('Grok Build', 'Standard');
  await send('workspace');
  // The next agent works in the same folder.
  await log.getByText(new RegExp(`Grok turn 1\\. Workspace: ${folder}`)).waitFor();
  await page.getByText('Response complete.', { exact: true }).waitFor();

  assert.equal(await log.getByRole('group', { name: 'Codex', exact: true }).getByText('Fast', { exact: true }).count(), 1, 'named only where the agent or model changes');
  await log.getByRole('group', { name: 'Mock', exact: true }).getByText(/Prompt: Keep this reply/).waitFor();
  assert.equal(page.url(), threadUrl);
  assert.equal(await page.getByRole('heading', { name: 'Keep this reply', exact: true }).count(), 1);
  assert.equal(await log.getByRole('article').count(), 4);
});

test('Home scopes threads to a whole project and supports the unified model picker', { timeout: 40_000 }, async (context) => {
  const { application, page, workspace } = await launchWorkbench(context, false, true);
  const userData = await application.evaluate(({ app }) => app.getPath('userData'));
  assert.equal(await realpath(userData), path.dirname(workspace));
  const notes = path.join(userData, 'notes');
  const scratch = path.join(userData, 'scratch');
  await Promise.all([mkdir(notes), mkdir(scratch)]);
  await application.evaluate(({ dialog }, folders) => {
    let picks = 0;
    dialog.showOpenDialog = async (_owner, options?: Electron.OpenDialogOptions) => {
      if (options?.buttonLabel !== 'Add folders' || !options.properties?.includes('multiSelections')) {
        throw new Error('Expected the multi-folder picker; Codex should use all project folders.');
      }
      picks++;
      return { canceled: false, filePaths: picks === 1 ? folders.slice(0, 2) : [folders[0]!, folders[2]!] };
    };
  }, [workspace, notes, scratch]);
  const button = (name: string) => page.getByRole('button', { name, exact: true });
  const heading = (name: string) => page.getByRole('heading', { name, exact: true, level: 1 });
  const projectName = 'Research workspace';
  const project = page.getByRole('group', { name: projectName, exact: true });
  const projectToggle = project.getByRole('button', { name: projectName, exact: true });
  const details = page.getByRole('region', { name: `${projectName} details`, exact: true });
  const projectLink = details.getByRole('link', { name: `Open ${projectName} overview`, exact: true });
  async function openProjectOverview() {
    await projectToggle.hover();
    await projectLink.click();
    await details.waitFor({ state: 'hidden' });
  }
  const addProject = button('Add project');
  assert.equal(await addProject.evaluate((element) => getComputedStyle(element).opacity), '1');
  const newThread = button('New thread');
  await page.getByRole('searchbox', { name: 'Find a thread' }).focus();
  await page.keyboard.press('Tab');
  assert.equal(await newThread.evaluate((element) => element === document.activeElement), true);
  await addProject.focus();
  await page.keyboard.press('Enter');
  const modal = page.getByRole('dialog', { name: 'New project' });
  const name = modal.getByRole('textbox', { name: 'Project name' });
  const create = modal.getByRole('button', { name: 'Create project' });
  await modal.waitFor();
  await name.and(page.locator(':focus')).waitFor();
  await modal.getByRole('status').getByText('0 of 16 selected').waitFor();
  assert.equal(await create.isEnabled(), false);
  await name.fill('Cancelled project');
  await modal.getByRole('button', { name: 'Cancel' }).click();
  await modal.waitFor({ state: 'hidden' });
  await button('Add project').click();
  await modal.waitFor();
  assert.equal(await name.inputValue(), '');
  await name.fill(projectName);
  assert.equal(await create.isEnabled(), false);
  const folders = modal.getByRole('list', { name: 'Selected source folders' });
  const addFolders = modal.getByRole('button', { name: 'Add folders' });
  await addFolders.click();
  await folders.getByText('notes', { exact: true }).waitFor();
  await folders.getByRole('listitem').filter({ hasText: 'Working directory' }).getByText('workspace', { exact: true }).waitFor();
  await modal.getByRole('status').getByText('2 of 16 selected').waitFor();
  await addFolders.click();
  await folders.getByRole('button', { name: /^Remove scratch · / }).click();
  await addFolders.and(page.locator(':focus')).waitFor();
  assert.equal(await folders.getByRole('listitem').count(), 2);
  assert.equal(await create.evaluate(async (element) => {
    await Promise.all(element.getAnimations().map((animation) => animation.finished));
    return getComputedStyle(element).backgroundColor;
  }), 'rgb(236, 236, 236)');
  await create.click();
  await modal.waitFor({ state: 'hidden' });
  await heading(projectName).waitFor();
  assert.equal(await projectToggle.locator('svg').count(), 1);
  assert.equal(await project.evaluate((element) => getComputedStyle(element.parentElement!).borderTopWidth), '0px');
  assert.equal(await project.evaluate((element) => getComputedStyle(element).borderBottomWidth), '0px');
  assert.equal(await projectLink.count(), 0);
  assert.equal(await projectToggle.getAttribute('aria-expanded'), 'true');
  await projectToggle.hover();
  await details.getByRole('heading', { name: projectName, exact: true }).waitFor();
  assert.equal(await details.evaluate((element) => getComputedStyle(element.parentElement!).padding), '0px');
  await details.getByText('0 threads', { exact: true }).waitFor();
  await details.getByRole('heading', { name: 'Source folders · 2', exact: true }).waitFor();
  assert.match(await details.getByRole('list').textContent() ?? '', /notes · /);
  await projectToggle.focus();
  await page.keyboard.press('Tab');
  assert.equal(await projectLink.evaluate((element) => element === document.activeElement), true);
  await page.keyboard.press('Escape');
  await details.waitFor({ state: 'hidden' });
  const standalone = page.getByRole('group', { name: 'No project', exact: true });
  assert.equal(await newThread.count(), 1);
  const idleBackground = await newThread.evaluate((element) => getComputedStyle(element).backgroundColor);
  assert.equal(idleBackground, 'rgba(0, 0, 0, 0)');
  async function hoverBackground(row: typeof newThread) {
    await row.hover();
    return row.evaluate(async (element) => {
      // A transition replaced by another is rejected rather than finished, and the other one still has to end.
      for (let running = element.getAnimations(); running.length; running = element.getAnimations()) {
        await Promise.allSettled(running.map((animation) => animation.finished));
      }
      return getComputedStyle(element).backgroundColor;
    });
  }
  assert.equal(await standalone.getByRole('link').count(), 0);
  await projectToggle.evaluate((element) => element.blur());
  const hoveredBackground = await hoverBackground(projectToggle);
  assert.equal(hoveredBackground, 'rgb(37, 37, 37)');
  assert.equal(await hoverBackground(newThread), hoveredBackground);
  const sidebarInk = await projectToggle.locator('span').evaluate((element) => getComputedStyle(element).color);
  const fontSize = (row: typeof newThread) => row.evaluate((element) => parseFloat(getComputedStyle(element).fontSize));
  assert.ok(await fontSize(page.getByRole('heading', { name: 'Projects', exact: true })) < await fontSize(projectToggle));

  await newThread.click();
  const composer = page.getByRole('region', { name: 'Message composer' });
  // The visible box holds the message and Send; the chips sit under it inside the same region.
  const composerBox = composer.locator('form');
  const select = (label: string) => composer.getByRole(label === 'Model' ? 'button' : 'combobox', { name: label, exact: true });
  async function choose(label: string, value: string) {
    await select(label).click();
    if (label === 'Model') {
      const tab = value === 'Mock agent' ? 'Mock' : 'Codex';
      await page.getByRole('tab', { name: tab, exact: true }).click();
    }
    await page.getByRole('option', { name: value, exact: true }).click();
    if (label === 'Model' && value !== 'Mock agent') await button('Use model').and(page.locator(':enabled')).click();
  }
  const message = composer.getByRole('textbox', { name: 'Message' });
  await select('Project').getByText(projectName).waitFor();
  assert.equal(await message.evaluate((element) => element === document.activeElement), true);
  const focusedBackground = await composerBox.evaluate((element) => {
    const { backgroundColor, backgroundImage } = getComputedStyle(element);
    return { backgroundColor, backgroundImage };
  });
  await select('Project').focus();
  assert.deepEqual(await composerBox.evaluate((element) => {
    const { backgroundColor, backgroundImage } = getComputedStyle(element);
    return { backgroundColor, backgroundImage };
  }), focusedBackground);
  await select('Project').press('Shift+Tab');
  await message.and(page.locator(':focus')).waitFor();
  assert.equal(await composerBox.evaluate((element) => getComputedStyle(element).outlineStyle), 'solid');
  await message.press('x');
  assert.equal(await message.innerText(), 'x');
  await message.and(page.locator(':focus')).waitFor();
  await composerBox.evaluate(async (element) => {
    const fades = element.getAnimations().filter((animation) =>
      animation instanceof CSSAnimation && animation.animationName === 'ui-input-focus-fade');
    await Promise.all(fades.map((fade) => fade.finished));
  });
  assert.equal(await composerBox.evaluate((element) => getComputedStyle(element).outlineStyle), 'none');
  await message.press('Backspace');
  // A project with two folders has a row for them above the message, which is one line while empty.
  const folderRow = composerBox.getByRole('group', { name: 'Folders' });
  await folderRow.waitFor();
  const emptyHeight = await composerBox.evaluate((element) => element.getBoundingClientRect().height);
  assert.ok(emptyHeight - (await folderRow.boundingBox())!.height < 60);
  const send = button('Send message');
  assert.equal(await send.evaluate((element) => {
    const { width, height } = element.getBoundingClientRect();
    return width === 32 && height === 32 && parseFloat(getComputedStyle(element).borderTopLeftRadius) === 10;
  }), true);
  const background = (control: typeof send) => control.evaluate(async (element) => {
    await Promise.all(element.getAnimations().map((animation) => animation.finished));
    return getComputedStyle(element).backgroundColor;
  });
  // The composer box uses the sidebar fill, a step above the canvas.
  assert.equal(await background(composerBox), 'rgb(22, 22, 22)');
  assert.equal(await send.isDisabled(), true);
  assert.equal(await send.evaluate(async (element) => {
    await Promise.all(element.getAnimations().map((animation) => animation.finished));
    return getComputedStyle(element).color;
  }), 'rgb(147, 147, 147)');
  const idleIcon = await send.locator('svg').innerHTML();
  await message.fill('One line\nTwo lines\nThree lines');
  // The box grows on the next frames, so wait for them.
  assert.ok(await composerBox.evaluate(async (element, before) => {
    for (let frame = 0; frame < 3; frame++) await new Promise(requestAnimationFrame);
    return element.getBoundingClientRect().height > before;
  }, emptyHeight));
  await send.and(page.locator(':enabled')).waitFor();
  assert.equal(await background(send), 'rgb(253, 253, 253)');
  assert.equal(await send.getAttribute('aria-keyshortcuts'), 'Enter');
  assert.equal(await send.locator('svg').innerHTML(), idleIcon);
  await message.clear();
  const projectSelect = select('Project');
  assert.equal(await projectSelect.evaluate((element) => getComputedStyle(element, '::after').content), 'none');
  await projectSelect.press('Enter');
  const projectChoices = page.getByRole('listbox');
  await projectChoices.waitFor();
  assert.equal(await projectChoices.getAttribute('data-side'), 'top');
  assert.ok((await projectChoices.getByRole('option', { name: projectName }).boundingBox())!.height <= 30);
  assert.equal(await projectChoices.getByRole('option', { name: projectName }).getAttribute('aria-selected'), 'true');
  await page.keyboard.press('Escape');
  await projectChoices.waitFor({ state: 'hidden' });
  assert.equal(await projectSelect.evaluate((element) => element === document.activeElement), true);
  await choose('Project', 'No project');
  await choose('Model', 'Mock agent');
  await select('Model').getByText('Mock agent').waitFor();
  await select('Model').locator('img').waitFor({ state: 'detached' });
  await select('Project').getByText('No project').waitFor();
  const standaloneTitle = 'Walk through wide screens and window sizing';
  await message.fill(standaloneTitle);
  await button('Send message').click();
  const standaloneThread = standalone.getByRole('link', { name: standaloneTitle, exact: true });
  const standaloneLabel = standaloneThread.locator('[data-title]');
  assert.deepEqual(await standaloneLabel.evaluate((element) => {
    const { textAlign, whiteSpace, textOverflow } = getComputedStyle(element);
    return { textAlign, whiteSpace, textOverflow, clipped: element.scrollWidth > element.clientWidth };
  }), { textAlign: 'left', whiteSpace: 'nowrap', textOverflow: 'ellipsis', clipped: true });
  // The whole title is in the preview that hovering opens.
  // A preview opens for a pointer that moves over the row.
  const rowBox = (await standaloneThread.boundingBox())!;
  await page.mouse.move(rowBox.x + 400, rowBox.y);
  await page.mouse.move(rowBox.x + 60, rowBox.y + rowBox.height / 2, { steps: 8 });
  const preview = page.getByRole('button', { name: 'Follow up' });
  await preview.waitFor();
  await page.getByText(standaloneTitle, { exact: true }).last().waitFor();
  await page.keyboard.press('Escape');
  await preview.waitFor({ state: 'hidden' });
  assert.equal(await projectToggle.getAttribute('data-active-project'), 'false');
  assert.equal(await projectToggle.locator('span').evaluate((element) => getComputedStyle(element).color), sidebarInk);

  await button('New thread').click();
  await choose('Project', projectName);
  await choose('Model', 'Standard');
  await select('Model').getByText('Standard', { exact: true }).waitFor();
  const projectControl = await select('Project').boundingBox();
  const modelControl = await select('Model').boundingBox();
  const sendControl = await button('Send message').boundingBox();
  assert.ok(projectControl && modelControl && sendControl);
  // Project and model sit as chips under the box: project at the start, model at the end under Send.
  assert.ok(projectControl.x < modelControl.x);
  assert.ok(projectControl.y >= sendControl.y + sendControl.height && modelControl.y >= sendControl.y + sendControl.height);
  assert.ok(Math.abs(modelControl.x + modelControl.width - (sendControl.x + sendControl.width)) <= 12);
  await message.fill('workspace');
  await button('Send message').click();
  await heading('workspace').waitFor();
  const sidebarThread = project.getByRole('link', { name: 'workspace', exact: true });
  await sidebarThread.waitFor();
  assert.equal(await sidebarThread.getAttribute('aria-current'), 'page');
  assert.equal(await hoverBackground(sidebarThread), 'rgb(46, 46, 46)');
  assert.equal(await standaloneThread.evaluate((element) => getComputedStyle(element).backgroundColor), idleBackground);
  await projectToggle.press('Enter');
  assert.equal(await projectToggle.getAttribute('aria-expanded'), 'false');
  await sidebarThread.waitFor({ state: 'hidden' });
  await heading('workspace').waitFor();
  await projectToggle.click();
  assert.equal(await projectToggle.getAttribute('aria-expanded'), 'true');
  await sidebarThread.waitFor();
  const log = page.getByRole('log', { name: 'Agent conversation' });
  await log.getByText(/Workspace: workspace, notes/).waitFor();
  await choose('Model', 'Fast');
  await select('Model').getByText('Fast').waitFor();
  await message.fill('model');
  await button('Send message').click();
  await log.getByText(/Model: fast/).waitFor();

  await button('New thread').click();
  await choose('Model', 'Fast');
  await select('Model').getByText('Fast', { exact: true }).waitFor();
  await message.fill('model');
  await button('Send message').click();
  await heading('model').waitFor();
  await log.getByText(/Model: fast/).waitFor();
  await button('New thread').click();
  await choose('Model', 'Mock agent');
  await select('Project').getByText(projectName).waitFor();
  await select('Model').getByText('Mock agent').waitFor();

  await page.reload();
  await project.getByRole('link', { name: 'workspace' }).waitFor();
  await openProjectOverview();
  await page.getByRole('main').getByText(/^notes · /).waitFor();
  const projectThreads = page.getByRole('region', { name: 'Project threads' });
  await projectThreads.getByRole('link', { name: 'workspace', exact: true }).click();
  await heading('workspace').waitFor();
  await openProjectOverview();
  await button('Remove project').click();
  await heading('New thread').waitFor();
  assert.equal(await project.isVisible(), false);
  await standalone.getByRole('link', { name: 'workspace' }).waitFor();

  const leftDivider = page.getByRole('separator', { name: 'Resize left sidebar' });
  await leftDivider.press('End');
  const mountedTitleTooltip = page.getByRole('tooltip', { includeHidden: true }).filter({ hasText: standaloneTitle });
  await mountedTitleTooltip.waitFor({ state: 'detached' });
  assert.equal(await standaloneLabel.evaluate((element) => element.scrollWidth > element.clientWidth), false);
});

test('the model picker lists only providers that can answer and leads to adding more', { timeout: 40_000 }, async (context) => {
  const { page } = await launchWorkbench(context);
  await page.getByRole('button', { name: 'New thread', exact: true }).click();
  const model = page.getByRole('button', { name: 'Model', exact: true });
  // With nothing set up there is still a way in, to where more are added.
  await model.click();
  const agents = page.getByRole('tablist', { name: 'Agents' }).getByRole('tab');
  assert.deepEqual(await agents.evaluateAll((tabs) => tabs.map((tab) => tab.getAttribute('aria-label'))), ['Mock']);
  await page.getByRole('dialog', { name: 'Model' }).getByRole('link', { name: 'Add providers' }).click();
  await page.getByRole('heading', { name: 'Providers', level: 1 }).waitFor();
});

test('a thread with no project starts in a folder of its own, removed with it while empty', { timeout: 40_000 }, async (context) => {
  const { application, page, profile } = await launchWorkbench(context, false, true);
  await application.evaluate(({ dialog }) => {
    dialog.showOpenDialog = async () => { throw new Error('Expected no folder dialog'); };
  });
  const button = (name: string) => page.getByRole('button', { name, exact: true });
  await button('New thread').click();
  await button('Model').click();
  await page.getByRole('tab', { name: 'Codex', exact: true }).click();
  await page.getByRole('option', { name: 'Fast', exact: true }).click();
  await page.keyboard.press('Escape');
  await page.getByRole('textbox', { name: 'Message' }).fill('workspace');
  await button('Send message').click();
  await page.getByRole('log', { name: 'Agent conversation' }).getByText(/Codex turn 1\. Workspace: \d{4}-\d{2}-\d{2}-\w+\./).waitFor();
  await page.getByText('Response complete.', { exact: true }).waitFor();
  const folders = path.join(profile, 'threads');
  assert.equal((await readdir(folders)).length, 1);

  await button('Thread actions').click();
  await page.getByRole('menuitem', { name: 'Delete thread', exact: true }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Delete', exact: true }).click();
  const deadline = Date.now() + 5000;
  while ((await readdir(folders)).length && Date.now() < deadline) await new Promise((resolve) => setTimeout(resolve, 50));
  assert.deepEqual(await readdir(folders), []);
});
