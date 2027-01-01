import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { rm, writeFile } from 'node:fs/promises';
import { setTimeout as delay } from 'node:timers/promises';
import path from 'node:path';
import { test } from 'node:test';
import type { Locator, Page } from 'playwright-core';
import type { DesktopApi } from '@yokai/workbench-contract';
import { launchWorkbench, sidePane, openFiles, openThread, filesProfile } from './workbench';

/** Saves a picture for review when YOKAI_SCREENSHOTS names a folder. */
const shoot = async (page: Page, name: string) => {
  if (!process.env.YOKAI_SCREENSHOTS) return;
  await delay(700); // Menus and the pane finish moving.
  await page.screenshot({ path: path.join(process.env.YOKAI_SCREENSHOTS, `${name}.png`) });
};

test('Files restores each conversation’s visibility and workspace state after restart', { timeout: 35_000 }, async (context) => {
  const projectId = randomUUID();
  const sessionId = randomUUID();
  const secondId = randomUUID();
  const { page, relaunch } = await launchWorkbench(context, false, false, {
    prepareProfile: filesProfile(projectId, sessionId, secondId),
  });
  await openThread(page, 'Files conversation', 'saved draft');
  await openFiles(page);
  const closePane = (target: typeof page) => target.getByRole('button', { name: 'Collapse right sidebar' });
  const expandPane = (target: typeof page) => target.getByRole('button', { name: 'Expand right sidebar' });
  const paneDivider = (target: typeof page) => target.getByRole('separator', { name: 'Resize right sidebar' });
  const paneWidth = (target: typeof page) => paneDivider(target).getAttribute('aria-valuetext').then((text) => parseInt(text!, 10));
  const defaultPaneWidth = await paneWidth(page);
  const paneHandle = await paneDivider(page).boundingBox();
  assert.ok(paneHandle);
  const paneHandleX = paneHandle.x + paneHandle.width / 2;
  const paneHandleY = paneHandle.y + paneHandle.height / 2;
  await page.mouse.move(paneHandleX, paneHandleY);
  await page.mouse.down();
  await page.mouse.move(paneHandleX - 56, paneHandleY, { steps: 5 });
  const firstPaneWidth = await paneWidth(page);
  assert.equal(firstPaneWidth, defaultPaneWidth + 56);
  await page.mouse.up();
  await closePane(page).press('Enter');
  await expandPane(page).press('Enter');
  assert.equal(await paneWidth(page), firstPaneWidth);
  const tree = page.getByRole('tree', { name: 'Workspace file tree' });
  const folder = (name: string) => tree.getByRole('treeitem', { name, exact: true });
  await folder('source').press('ArrowRight');
  await folder('src').press('ArrowRight');
  await folder('nested').press('ArrowRight');
  await folder('notes').press('ArrowRight');
  await folder('notes').and(tree.locator('[aria-expanded="true"]')).waitFor();
  await folder('notes').press('ArrowLeft');
  await folder('draft.txt').press('Enter');
  const preview = page.getByLabel('Selected file preview');
  await preview.getByText('The last file I opened').waitFor();
  const previewBounds = await preview.boundingBox();
  const treeBounds = await tree.boundingBox();
  // Even a narrow pane keeps the tree to the right of the file, both below the file header.
  assert.ok(previewBounds && treeBounds && previewBounds.x < treeBounds.x && Math.abs(previewBounds.y - treeBounds.y) < 60);
  const headingBounds = await sidePane(page).getByRole('heading', { level: 2 }).boundingBox();
  assert.ok(headingBounds && headingBounds.y + headingBounds.height <= treeBounds.y);
  const divider = page.getByRole('separator', { name: 'Resize file preview and tree', exact: true });
  const initialWidth = Number(await divider.getAttribute('aria-valuenow'));
  const handle = await divider.boundingBox();
  assert.ok(handle);
  await page.mouse.move(handle.x + handle.width / 2, handle.y + handle.height / 2);
  await page.mouse.down();
  await page.mouse.move(handle.x + handle.width / 2 - 30, handle.y + handle.height / 2, { steps: 6 });
  await page.mouse.up();
  const draggedWidth = Number(await divider.getAttribute('aria-valuenow'));
  assert.ok(draggedWidth < initialWidth);
  await divider.press('ArrowRight');
  const previewWidth = Number(await divider.getAttribute('aria-valuenow'));
  assert.ok(previewWidth > draggedWidth && previewWidth < initialWidth);
  await tree.evaluate((element) => { element.parentElement!.scrollTop = 120; });
  await preview.evaluate((element) => {
    element.scrollTop = 180;
    element.scrollLeft = 45;
  });
  const readState = (target: typeof page) => target.evaluate(async (id) => {
    const snapshot = await (window as unknown as { yokai: DesktopApi }).yokai.agentSnapshot(undefined);
    return snapshot.ok ? snapshot.value.sessions.find((entry) => entry.id === id)?.filesPane : undefined;
  }, sessionId);
  let saved = await readState(page);
  for (let attempt = 0; attempt < 50 && (saved?.treeScroll?.top !== 120 || saved.file?.scroll?.top !== 180); attempt++) {
    await delay(20);
    saved = await readState(page);
  }
  assert.ok(saved?.file);
  assert.ok(saved.file.path.endsWith(path.join('nested', 'draft.txt')));
  assert.deepEqual(saved.expanded.map((folder) => path.basename(folder)), ['source', 'src', 'nested']);
  assert.deepEqual(saved.treeScroll, { top: 120, left: 0 });
  assert.deepEqual(saved.file.scroll, { top: 180, left: 45 });
  assert.ok(saved.treeWidthPercent && Math.abs(saved.treeWidthPercent - (100 - previewWidth)) <= 1);
  assert.equal(saved.open, true);
  assert.equal(saved.width, firstPaneWidth);
  await openThread(page, 'Another conversation', 'independent workspace');
  await openFiles(page);
  assert.equal(await paneWidth(page), defaultPaneWidth);
  await paneDivider(page).press('ArrowLeft');
  const secondPaneWidth = await paneWidth(page);
  assert.ok(secondPaneWidth > defaultPaneWidth && secondPaneWidth < firstPaneWidth);
  await closePane(page).press('Enter');
  await expandPane(page).waitFor();
  const restored = await relaunch();
  await openThread(restored, 'Files conversation', 'saved draft');
  const restoredPreview = restored.getByLabel('Selected file preview');
  await restoredPreview.getByText('The last file I opened').waitFor();
  assert.ok(Math.abs(await paneWidth(restored) - firstPaneWidth) < 0.5);
  assert.ok(Math.abs(((await restored.locator('#home-utility').boundingBox())?.width ?? 0) - firstPaneWidth) < 0.5);
  const restoredTree = restored.getByRole('tree', { name: 'Workspace file tree' });
  const restoredDivider = restored.getByRole('separator', { name: 'Resize file preview and tree', exact: true });
  assert.ok(Math.abs(Number(await restoredDivider.getAttribute('aria-valuenow')) - previewWidth) <= 1);
  assert.equal(await restoredTree.evaluate((element) => element.parentElement!.scrollTop), 120);
  assert.deepEqual(await restoredPreview.evaluate((element) => ({
    top: element.scrollTop, left: element.scrollLeft,
  })), { top: 180, left: 45 });
  assert.equal(await restoredTree.getByRole('treeitem', { name: 'draft.txt', exact: true }).getAttribute('aria-selected'), 'true');
  for (const name of ['source', 'src', 'nested']) {
    assert.equal(await restoredTree.getByRole('treeitem', { name, exact: true }).getAttribute('aria-expanded'), 'true');
  }
  assert.equal(await restoredTree.getByRole('treeitem', { name: 'notes', exact: true }).getAttribute('aria-expanded'), 'false');
  await openThread(restored, 'Another conversation', 'independent workspace');
  await expandPane(restored).waitFor();
  assert.equal(await restoredTree.count(), 0);
  await expandPane(restored).press('Enter');
  await sidePane(restored).getByRole('tab', { name: 'Files', exact: true }).waitFor();
  assert.equal(await paneWidth(restored), secondPaneWidth);
  await restoredTree.getByRole('treeitem', { name: 'source', exact: true }).waitFor();
  assert.equal(await restoredTree.getByRole('treeitem', { name: 'source', exact: true }).getAttribute('aria-expanded'), 'false');
  assert.equal(await restored.getByLabel('Selected file preview').count(), 0);
});

test('the side pane opens tabs on request and keeps them per thread', { timeout: 35_000 }, async (context) => {
  const [projectId, sessionId, secondId] = [randomUUID(), randomUUID(), randomUUID()];
  const { page, relaunch } = await launchWorkbench(context, false, false, {
    prepareProfile: filesProfile(projectId, sessionId, secondId),
  });
  const pane = sidePane(page);
  await openThread(page, 'Files conversation', 'saved draft');
  await pane.getByRole('button', { name: 'Files', exact: true }).waitFor();
  assert.equal(await pane.getByRole('tab').count(), 0);
  await pane.getByRole('button', { name: 'Files', exact: true }).press('Enter');
  await pane.getByRole('tab', { name: 'Files', exact: true }).waitFor();
  const tree = pane.getByRole('tree', { name: 'Workspace file tree' });
  for (const folder of ['source', 'src', 'nested']) await tree.getByRole('treeitem', { name: folder, exact: true }).press('ArrowRight');
  await tree.getByRole('treeitem', { name: 'draft.txt', exact: true }).press('Enter');
  await pane.getByRole('tab', { name: 'draft.txt' }).waitFor();

  await openThread(page, 'Another conversation', 'independent workspace');
  await pane.getByRole('button', { name: 'Files', exact: true }).waitFor();
  assert.equal(await pane.getByRole('tab').count(), 0);
  await openThread(page, 'Files conversation', 'saved draft');
  await pane.getByRole('tab', { name: 'draft.txt' }).press('Backspace');
  await pane.getByRole('button', { name: 'Files', exact: true }).waitFor();
  assert.equal(await pane.getByRole('tab').count(), 0);
  await pane.getByRole('button', { name: 'Add to the side pane' }).click();
  await page.getByRole('menuitem', { name: 'Files' }).click();
  await pane.getByText('The last file I opened').waitFor();

  const restored = await relaunch();
  await openThread(restored, 'Files conversation', 'saved draft');
  const tab = sidePane(restored).getByRole('tab', { name: 'draft.txt' });
  await tab.waitFor();
  assert.equal(await tab.getAttribute('aria-selected'), 'true');
  await tab.locator('[data-close]').click();
  await sidePane(restored).getByRole('button', { name: 'Files', exact: true }).waitFor();
  assert.equal(await sidePane(restored).getByRole('tab').count(), 0);
});

test('a thread has a terminal that runs its shell in the project folder', { timeout: 60_000, skip: process.platform === 'win32' }, async (context) => {
  const [projectId, sessionId, secondId] = [randomUUID(), randomUUID(), randomUUID()];
  const { page, relaunch } = await launchWorkbench(context, false, false, {
    terminal: true, prepareProfile: filesProfile(projectId, sessionId, secondId),
  });
  const blocked: string[] = [];
  page.on('console', (message) => { if (message.text().includes('Content Security Policy')) blocked.push(message.text()); });
  const toggle = process.platform === 'darwin' ? 'Meta+j' : 'Control+j';
  const inTerminal = () => page.evaluate(() => Boolean(document.activeElement?.closest('[data-terminal]')));
  const shows = (text: string, within: Page = page) => sidePane(within).locator('.xterm-rows').filter({ hasText: text }).waitFor();
  async function type(command: string) {
    await page.keyboard.type(command);
    await page.keyboard.press('Enter');
  }

  await openThread(page, 'Files conversation', 'saved draft');
  const pane = sidePane(page);
  await pane.getByRole('button', { name: 'Terminal', exact: true }).waitFor();
  // The app's own load already reports blocked inline styles; the terminal must add none.
  await page.waitForTimeout(500);
  blocked.length = 0;
  await page.keyboard.press(toggle);
  await pane.getByRole('tab', { name: 'Terminal', exact: true }).waitFor();
  await shows('$');
  assert.equal(await inTerminal(), true);
  await type('echo yokai-$((6*7)); basename "$PWD"');
  await shows('yokai-42');
  await shows('source');
  await type("printf '\\033[32mGREEN\\033[0m\\n'");
  const green = pane.locator('.xterm-rows span', { hasText: /^GREEN$/ });
  await green.waitFor();
  assert.equal(await green.evaluate((element) => getComputedStyle(element).color), 'rgb(166, 227, 161)');
  assert.deepEqual(blocked, []);

  await page.keyboard.press(toggle);
  assert.equal(await inTerminal(), false);
  assert.equal(await page.evaluate(() => document.activeElement?.getAttribute('aria-label')), 'Message');
  await page.keyboard.press(toggle);
  assert.equal(await inTerminal(), true);

  // The shell goes on while another thread is read.
  await type('sleep 0.6; echo later-$((1+1))');
  await openThread(page, 'Another conversation', 'independent workspace');
  await pane.getByRole('button', { name: 'Terminal', exact: true }).waitFor();
  assert.equal(await pane.getByRole('tab').count(), 0);
  await page.waitForTimeout(900);
  await openThread(page, 'Files conversation', 'saved draft');
  await shows('later-2');
  await shows('yokai-42');

  await pane.getByRole('button', { name: 'Add to the side pane' }).click();
  await page.getByRole('menuitem', { name: 'Terminal' }).click();
  const second = pane.getByRole('tab', { name: 'Terminal 2' });
  await second.waitFor();
  // The number stays in view when a narrow pane cuts the name short.
  const number = second.getByText('2', { exact: true });
  assert.equal(await number.evaluate((element) => element.scrollWidth <= element.clientWidth && element.getBoundingClientRect().width > 0), true);
  await shows('$');
  await page.waitForFunction(() => Boolean(document.activeElement?.closest('[data-terminal="terminal-2"]')));
  await type('exit 3');
  await pane.getByText('The shell exited with code 3.').waitFor();
  await pane.getByRole('button', { name: 'Restart' }).click();
  await pane.getByText('The shell exited').waitFor({ state: 'detached' });
  await shows('$');

  // A running program is not ended without asking.
  await pane.getByRole('textbox').focus();
  await type('sleep 30');
  await page.waitForTimeout(400);
  await second.locator('[data-close]').click();
  const confirm = page.getByRole('alertdialog', { name: 'Close terminal?' });
  await confirm.getByRole('button', { name: 'Cancel' }).click();
  await second.waitFor();
  await second.locator('[data-close]').click();
  await confirm.getByRole('button', { name: 'Close terminal' }).click();
  await second.waitFor({ state: 'detached' });

  // After a restart of the app the tab is back with a new shell.
  const restored = await relaunch();
  await openThread(restored, 'Files conversation', 'saved draft');
  await sidePane(restored).getByRole('tab', { name: 'Terminal', exact: true }).waitFor();
  await shows('$', restored);
  assert.equal(await sidePane(restored).locator('.xterm-rows').filter({ hasText: 'yokai-42' }).count(), 0);
  await sidePane(restored).getByRole('tab', { name: 'Terminal', exact: true }).locator('[data-close]').click();
  await sidePane(restored).getByRole('button', { name: 'Terminal', exact: true }).waitFor();
});

test('markdown and HTML files open rendered and toggle to their source', { timeout: 40_000 }, async (context) => {
  const [projectId, sessionId, secondId] = [randomUUID(), randomUUID(), randomUUID()];
  const base = filesProfile(projectId, sessionId, secondId);
  const { page } = await launchWorkbench(context, false, false, {
    prepareProfile: async (profile) => {
      await base(profile);
      await writeFile(path.join(profile, 'source', 'notes', 'readme.md'), '# Rendered title\n\nSome **bold** words.');
      await writeFile(path.join(profile, 'source', 'notes', 'page.html'), '<h1 id="heading">Page heading</h1>');
      await writeFile(path.join(profile, 'source', 'notes', 'other.html'), '<h1>Other heading</h1>');
    },
  });
  const pane = sidePane(page);
  await openThread(page, 'Files conversation', 'saved draft');
  await openFiles(page);
  const tree = pane.getByRole('tree', { name: 'Workspace file tree' });
  for (const folder of ['source', 'notes']) await tree.getByRole('treeitem', { name: folder, exact: true }).press('ArrowRight');
  await tree.getByRole('treeitem', { name: 'readme.md', exact: true }).press('Enter');
  const rendered = pane.getByLabel('Rendered file');
  await rendered.getByRole('heading', { name: 'Rendered title' }).waitFor();
  const view = pane.getByRole('radiogroup', { name: 'File view' });
  await view.getByRole('radio', { name: 'Code' }).click();
  await pane.getByLabel('Selected file preview').getByText('# Rendered title').waitFor();
  assert.equal(await rendered.count(), 0);
  await view.getByRole('radio', { name: 'Preview' }).click();
  await rendered.getByRole('heading', { name: 'Rendered title' }).waitFor();
  await tree.getByRole('treeitem', { name: 'page.html', exact: true }).press('Enter');
  await pane.frameLocator('iframe[title="Rendered file"]').getByRole('heading', { name: 'Page heading' }).waitFor();
  // Another HTML file replaces the page rather than leaving the old one.
  await tree.getByRole('treeitem', { name: 'other.html', exact: true }).press('Enter');
  await pane.frameLocator('iframe[title="Rendered file"]').getByRole('heading', { name: 'Other heading' }).waitFor();
  // A text file has nothing to switch between.
  await tree.getByRole('treeitem', { name: 'note.txt', exact: true }).press('Enter');
  await pane.getByLabel('Selected file preview').getByText('Another folder').waitFor();
  assert.equal(await view.count(), 0);
});

test('the + button opens another Files tab, each with its own file', { timeout: 40_000 }, async (context) => {
  const [projectId, sessionId, secondId] = [randomUUID(), randomUUID(), randomUUID()];
  const { page, relaunch } = await launchWorkbench(context, false, false, {
    prepareProfile: filesProfile(projectId, sessionId, secondId),
  });
  const pane = sidePane(page);
  const addFiles = async (target: Page) => {
    await sidePane(target).getByRole('button', { name: 'Add to the side pane' }).click();
    await target.getByRole('menuitem', { name: 'Files' }).click();
  };
  await openThread(page, 'Files conversation', 'saved draft');
  await openFiles(page);
  const tree = pane.getByRole('tree', { name: 'Workspace file tree' });
  for (const folder of ['source', 'src', 'nested', 'notes']) await tree.getByRole('treeitem', { name: folder, exact: true }).press('ArrowRight');
  await tree.getByRole('treeitem', { name: 'draft.txt', exact: true }).press('Enter');
  await pane.getByRole('tab', { name: 'draft.txt' }).waitFor();

  await addFiles(page);
  await pane.getByRole('tab', { name: 'Files', exact: true }).and(page.locator('[aria-selected="true"]')).waitFor();
  await pane.getByText('Choose a file from the tree to preview it.').waitFor();
  // The tree is shared, so it stays as it was.
  await tree.getByRole('treeitem', { name: 'note.txt', exact: true }).press('Enter');
  const preview = pane.getByLabel('Selected file preview');
  await preview.getByText('Another folder').waitFor();
  assert.equal(await pane.getByRole('tab').count(), 2);
  // Tab names are never cut short: the strip scrolls, and keeps the chosen tab in view.
  const [paneBounds, chosenBounds] = [await pane.boundingBox(), await pane.getByRole('tab', { name: 'note.txt' }).boundingBox()];
  assert.ok(paneBounds && chosenBounds && chosenBounds.x >= paneBounds.x && chosenBounds.x + chosenBounds.width <= paneBounds.x + paneBounds.width + 1);
  await pane.getByRole('tab', { name: 'draft.txt' }).click();
  await preview.getByText('The last file I opened').waitFor();
  await pane.getByRole('tab', { name: 'note.txt' }).click();
  await preview.getByText('Another folder').waitFor();

  const restored = await relaunch();
  const after = sidePane(restored);
  await openThread(restored, 'Files conversation', 'saved draft');
  await after.getByRole('tab', { name: 'note.txt' }).waitFor();
  await after.getByLabel('Selected file preview').getByText('Another folder').waitFor();
  await after.getByRole('tab', { name: 'draft.txt' }).click();
  await after.getByLabel('Selected file preview').getByText('The last file I opened').waitFor();
  // Closing one of two forgets its file, so the next new tab starts empty.
  await after.getByRole('tab', { name: 'draft.txt' }).press('Backspace');
  await after.getByLabel('Selected file preview').getByText('Another folder').waitFor();
  await addFiles(restored);
  await after.getByText('Choose a file from the tree to preview it.').waitFor();
  assert.equal(await after.getByRole('tab', { name: 'draft.txt' }).count(), 0);
  assert.equal(await after.getByRole('tab').count(), 2);
});

test('Files shows the file beside a tree that can be hidden', { timeout: 40_000 }, async (context) => {
  const [projectId, sessionId, secondId] = [randomUUID(), randomUUID(), randomUUID()];
  const { application, page, relaunch } = await launchWorkbench(context, false, false, {
    prepareProfile: filesProfile(projectId, sessionId, secondId),
  });
  await application.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0]?.setContentSize(1280, 800));
  const widen = async (target: Page) => {
    await sidePane(target).getByRole('button', { name: 'Full view' }).click();
    await sidePane(target).getByRole('button', { name: 'Exit full view' }).waitFor();
  };
  await openThread(page, 'Files conversation', 'saved draft');
  await openFiles(page);
  await widen(page);
  const pane = sidePane(page);
  const tree = pane.getByRole('tree', { name: 'Workspace file tree' });
  for (const folder of ['source', 'notes']) await tree.getByRole('treeitem', { name: folder, exact: true }).press('ArrowRight');
  await tree.getByRole('treeitem', { name: 'note.txt', exact: true }).press('Enter');
  const preview = pane.getByLabel('Selected file preview');
  await preview.getByText('Another folder').waitFor();
  const [previewBounds, treeBounds] = [await preview.boundingBox(), await tree.boundingBox()];
  assert.ok(previewBounds && treeBounds);
  assert.ok(previewBounds.x < treeBounds.x && Math.abs(previewBounds.y - treeBounds.y) < 60);
  // The box above the tree finds a file anywhere below, and picking it shows it in the tree.
  const searchBox = pane.getByRole('searchbox', { name: 'Search files' });
  await searchBox.fill('draft');
  const results = pane.getByRole('list', { name: 'Matching files' });
  await results.getByRole('button', { name: 'src/nested/draft.txt' }).waitFor();
  assert.equal(await tree.isVisible(), false);
  await searchBox.fill('nothing-like-this');
  await pane.getByText('No matching files.').waitFor();
  await searchBox.press('Escape');
  await tree.waitFor();
  assert.equal(await searchBox.inputValue(), '');
  // Escape cleared the search and left the full view as it was.
  await pane.getByRole('button', { name: 'Exit full view' }).waitFor();
  await searchBox.fill('draft');
  await results.getByRole('button', { name: 'src/nested/draft.txt' }).waitFor();
  await searchBox.press('Enter');
  await preview.getByText('The last file I opened').waitFor();
  const found = tree.getByRole('treeitem', { name: 'draft.txt', exact: true });
  await found.waitFor();
  assert.equal(await found.getAttribute('aria-selected'), 'true');
  await tree.getByRole('treeitem', { name: 'note.txt', exact: true }).press('Enter');
  await preview.getByText('Another folder').waitFor();
  // Files and folders carry their type's Catppuccin icon in the tree, the tab and the header.
  const icon = (within: Locator) => within.locator('[data-file-icon]').first().getAttribute('data-file-icon');
  const row = (name: string) => tree.getByRole('treeitem', { name, exact: true }).locator('[data-slot="tree-label"]').first();
  assert.equal(await icon(row('source')), 'folder-src-open');
  // Picking the search result opened the folders down to it.
  assert.equal(await icon(row('src')), 'folder-src-open');
  assert.equal(await icon(row('note.txt')), 'text');
  const header = pane.getByRole('heading', { level: 2 });
  assert.equal(await icon(pane.getByRole('tab', { name: 'note.txt' })), 'text');
  assert.equal(await icon(header), 'text');
  assert.match(await header.innerText(), /note\.txt\s+notes/);
  await application.evaluate(({ clipboard }) => clipboard.writeText('before'));
  await pane.getByRole('button', { name: 'Copy path' }).click();
  const clipboard = () => application.evaluate(({ clipboard }) => clipboard.readText());
  for (let attempt = 0; attempt < 50 && await clipboard() === 'before'; attempt++) await page.waitForTimeout(50);
  assert.match(await clipboard(), /notes\/note\.txt$/);

  await pane.getByRole('button', { name: 'Hide file tree' }).press('Enter');
  // A hidden tree is collapsed to nothing and takes no focus; it stays mounted to keep its place.
  const collapsed = (target: Page) => sidePane(target).locator('[data-slot="resizable-panel"][data-collapsed][inert] [role="tree"]');
  await collapsed(page).waitFor({ state: 'attached' });
  const wide = await preview.boundingBox();
  assert.ok(wide && wide.width > previewBounds.width);
  const hidden = (target: Page, id: string) => target.evaluate(async (threadId) => {
    const snapshot = await (window as unknown as { yokai: DesktopApi }).yokai.agentSnapshot(undefined);
    return snapshot.ok ? snapshot.value.sessions.find((entry) => entry.id === threadId)?.filesPane?.treeHidden : undefined;
  }, id);
  await pane.getByRole('button', { name: 'Exit full view' }).click();
  await openThread(page, 'Another conversation', 'independent workspace');
  await openFiles(page);
  await pane.getByRole('button', { name: 'Hide file tree' }).click();
  for (let attempt = 0; attempt < 50 && !await hidden(page, secondId); attempt++) await delay(20);

  const restored = await relaunch();
  const restoredPane = sidePane(restored);
  await openThread(restored, 'Another conversation', 'independent workspace');
  await restoredPane.getByRole('button', { name: 'Show file tree' }).waitFor();
  await openThread(restored, 'Files conversation', 'saved draft');
  await restoredPane.getByLabel('Selected file preview').getByText('Another folder').waitFor();
  const restoredTree = restoredPane.getByRole('tree', { name: 'Workspace file tree' });
  await collapsed(restored).waitFor({ state: 'attached' });
  await restoredPane.getByRole('button', { name: 'Show file tree' }).press('Enter');
  await collapsed(restored).waitFor({ state: 'detached' });
  assert.equal(await restoredTree.getByRole('treeitem', { name: 'notes', exact: true }).getAttribute('aria-expanded'), 'true');
});

test('Changes reviews what the last turn edited and what is not committed', { timeout: 60_000 }, async (context) => {
  const [projectId, sessionId, secondId] = [randomUUID(), randomUUID(), randomUUID()];
  let root = '';
  const { application, page, relaunch } = await launchWorkbench(context, false, false, {
    prepareProfile: async (profile) => {
      await filesProfile(projectId, sessionId, secondId)(profile);
      root = path.join(profile, 'source');
      const git = (...args: string[]) => execFileSync('git', ['-C', root, '-c', 'user.name=Test', '-c', 'user.email=test@example.invalid',
        '-c', 'commit.gpgsign=false', ...args], { stdio: 'ignore' });
      git('init', '--quiet', '--initial-branch=main');
      git('config', 'user.name', 'Test');
      git('config', 'user.email', 'test@example.invalid');
      git('config', 'commit.gpgsign', 'false');
      git('add', '.');
      git('commit', '--quiet', '-m', 'first');
      await writeFile(path.join(root, 'notes', 'note.txt'), 'Another folder, changed');
      await writeFile(path.join(root, 'notes', 'new.txt'), 'A new note');
    },
  });
  await application.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0]?.setContentSize(1280, 800));
  await openThread(page, 'Files conversation', 'saved draft');
  const pane = sidePane(page);
  await pane.getByRole('button', { name: 'Changes', exact: true }).click();
  const tab = pane.getByRole('tab', { name: 'Changes', exact: true });
  await tab.waitFor();
  await pane.getByRole('button', { name: 'Full view', exact: true }).click();
  const source = (within: typeof pane) => within.getByRole('button', { name: /^Changes shown/ });
  const show = async (within: typeof pane, window: typeof page, name: string) => {
    await source(within).click();
    await window.getByRole('menuitemcheckbox', { name: new RegExp(`^${name}`) }).click();
  };
  // What is not committed comes first, with the first file open and the tree beside it.
  await pane.getByRole('button', { name: 'Changes shown: Uncommitted' }).waitFor();
  const list = pane.getByRole('region', { name: 'Files changed' });
  const row = (name: RegExp) => list.getByRole('button', { name });
  const tree = pane.getByRole('tree', { name: 'Changed files' });
  const unread = pane.getByText(/^\d+ unread$/);
  const refresh = async (within: typeof pane, window: typeof page) => {
    await within.getByRole('button', { name: 'More options' }).click();
    await window.getByRole('menuitem', { name: 'Refresh changes' }).click();
  };
  await row(/^notes\/new\.txt, added, unread$/).waitFor();
  assert.deepEqual(await list.locator('.fold-head > button:first-of-type').evaluateAll((rows) => rows.map((entry) => entry.getAttribute('aria-label'))),
    ['notes/new.txt, added, unread', 'notes/note.txt, modified, unread']);
  await pane.getByText('2 unread').waitFor();
  const added = pane.getByRole('region', { name: 'Changes to notes/new.txt' });
  const diff = pane.getByRole('region', { name: 'Changes to notes/note.txt' });
  await added.getByText('A new note').waitFor();
  assert.equal(await diff.count(), 0);
  const [diffBounds, treeBounds] = [await added.boundingBox(), await tree.boundingBox()];
  assert.ok(diffBounds && treeBounds && diffBounds.x < treeBounds.x);
  // A file Git has never seen is left out of the commit until it is included.
  assert.equal(await pane.getByRole('checkbox', { name: 'Include notes/new.txt in the commit' }).getAttribute('aria-checked'), 'false');
  assert.equal(await pane.getByRole('checkbox', { name: 'Include notes/note.txt in the commit' }).getAttribute('aria-checked'), 'true');
  await pane.getByRole('button', { name: 'Commit 1 file', exact: true }).waitFor();

  await row(/new\.txt, added/).focus();
  await page.keyboard.press('/');
  await pane.getByRole('searchbox', { name: 'Filter files' }).fill('note.t');
  await tree.getByRole('treeitem', { name: 'new.txt' }).waitFor({ state: 'detached' });
  await pane.getByRole('searchbox', { name: 'Filter files' }).press('Escape');
  await tree.getByRole('treeitem', { name: 'new.txt' }).waitFor();

  // Moving on opens the next file and reads both.
  await row(/new\.txt, added/).focus();
  await page.keyboard.press('j');
  await diff.getByText('Another folder, changed').waitFor();
  await unread.waitFor({ state: 'detached' });
  const viewOption = async (role: 'menuitem' | 'menuitemcheckbox', name: string) => {
    await pane.getByRole('button', { name: 'More options' }).click();
    await page.getByRole(role, { name }).click();
  };
  await viewOption('menuitem', 'Collapse all');
  await added.waitFor({ state: 'detached' });
  await diff.waitFor({ state: 'detached' });
  await viewOption('menuitem', 'Expand all');
  await added.waitFor();
  await viewOption('menuitemcheckbox', 'Side by side');
  await diff.getByRole('columnheader', { name: 'Before' }).waitFor({ state: 'attached' });
  await viewOption('menuitemcheckbox', 'Side by side');
  // A further edit makes the file unread again.
  await writeFile(path.join(root, 'notes', 'note.txt'), 'Another folder, changed twice');
  await refresh(pane, page);
  await row(/note\.txt, modified, unread/).click();
  await row(/note\.txt, modified/).click();
  await unread.waitFor({ state: 'detached' });
  await pane.getByRole('button', { name: 'Actions for notes/new.txt' }).click();
  await page.getByRole('menuitem', { name: 'Mark unread', exact: true }).click();
  await pane.getByText('1 unread').waitFor();
  await page.getByRole('menu').waitFor({ state: 'detached' });
  await shoot(page, 'changes-1-wide');

  await pane.getByRole('button', { name: 'Actions for notes/note.txt' }).click();
  await page.getByRole('menuitem', { name: 'Open in Files', exact: true }).click();
  await pane.getByRole('tab', { name: 'note.txt' }).waitFor();
  await pane.getByLabel('Selected file preview').getByText('Another folder, changed twice').waitFor();

  const restored = await relaunch();
  await openThread(restored, 'Files conversation', 'saved draft');
  const after = sidePane(restored);
  await after.getByRole('tab', { name: 'Changes', exact: true }).click();
  await after.getByText('1 unread').waitFor();
  await shoot(restored, 'changes-2-docked');
  // Changes opens once.
  await after.getByRole('button', { name: 'Add to the side pane' }).click();
  await restored.getByRole('menuitem', { name: 'Changes' }).click();
  assert.equal(await after.getByRole('tab', { name: 'Changes', exact: true }).count(), 1);

  // The docked pane has no room for the tree, so it lies over the files until one is chosen.
  const narrowTree = after.getByRole('tree', { name: 'Changed files' });
  assert.equal(await narrowTree.count(), 0);
  await after.getByRole('button', { name: 'Show file tree' }).click();
  await shoot(restored, 'changes-3-docked-tree');
  await narrowTree.getByRole('treeitem', { name: 'note.txt' }).click();
  await narrowTree.waitFor({ state: 'detached' });
  await after.getByRole('region', { name: 'Changes to notes/note.txt' }).waitFor();
  await after.getByText(/^\d+ unread$/).waitFor({ state: 'detached' });
  await show(after, restored, 'Last turn');
  await after.getByText('The last turn edited no files').or(after.getByText('No turn yet')).waitFor();
  await restored.getByRole('combobox', { name: 'Scenario' }).click();
  await restored.getByRole('option', { name: 'Tool activity', exact: true }).click();
  await restored.getByRole('textbox', { name: 'Message' }).fill('edit something');
  await restored.getByRole('button', { name: 'Send message' }).click();
  const sample = after.getByRole('region', { name: 'Changes to sample.test.ts' });
  await sample.getByText('const dir = await makeTempDir();').waitFor();
  // Both sides of a diff are highlighted as the file's language.
  assert.equal(await sample.locator('.hljs-keyword').filter({ hasText: 'const' }).count(), 3);

  // The mock turn waits for an answer, and switching waits for the turn.
  await restored.getByRole('button', { name: 'Allow once' }).click();
  await show(after, restored, 'Uncommitted');
  await after.getByRole('checkbox', { name: 'Include notes/new.txt in the commit' }).click();
  await after.getByRole('button', { name: 'Commit 2 files', exact: true }).click();
  await after.getByRole('button', { name: 'Write the message now' }).click();
  await after.getByRole('alert').filter({ hasText: 'could not write a commit message' }).waitFor();
  await after.getByRole('textbox', { name: 'Commit message' }).fill('Add a note');
  await shoot(restored, 'changes-4-docked-commit');
  await after.getByRole('button', { name: 'Commit', exact: true }).click();
  // Local Git hooks may run longer than the default five-second UI timeout.
  await after.getByText('Everything is committed').waitFor({ timeout: 20_000 });
  const read = (...args: string[]) => execFileSync('git', ['-C', root, ...args], { encoding: 'utf8' }).trim();
  assert.equal(read('log', '--format=%s', '-1'), 'Add a note');

  await restored.getByRole('button', { name: 'Branch main', exact: true }).first().click();
  await restored.getByRole('combobox', { name: 'Find or create a branch' }).fill('feature/note');
  await restored.getByRole('option', { name: /Create/ }).click();
  await restored.getByRole('button', { name: 'Branch feature/note' }).first().waitFor();
  assert.equal(read('symbolic-ref', '--short', 'HEAD'), 'feature/note');

  // The commits are listed only under Commits, the newest one open.
  assert.equal(await after.getByRole('navigation', { name: 'Commits' }).count(), 0);
  await show(after, restored, 'Commits');
  const commits = after.getByRole('navigation', { name: 'Commits' });
  const opened = (title: RegExp) => commits.locator('.fold-head > button[aria-expanded="true"]').filter({ hasText: title });
  await opened(/Add a note/).waitFor();
  await commits.getByRole('region', { name: 'Changes to notes/new.txt' }).getByText('A new note').waitFor();
  await commits.getByRole('button', { name: /^notes\/note\.txt, modified/ }).click();
  await commits.getByRole('region', { name: 'Changes to notes/note.txt' }).getByText('Another folder, changed twice').waitFor();
  await shoot(restored, 'changes-5-docked-clean');
  await after.getByRole('button', { name: 'Full view', exact: true }).click();
  // A tree closed for want of room comes back with it.
  await after.getByRole('tree', { name: 'Changed files' }).waitFor();
  // The tree's width follows its divider.
  const divider = after.getByRole('separator', { name: 'Resize file tree' });
  const treeColumn = after.getByRole('complementary', { name: 'File tree' });
  const before = (await treeColumn.boundingBox())!.width;
  await divider.press('ArrowLeft');
  await restored.waitForFunction((width) => document.querySelector('aside[aria-label="File tree"]')!.getBoundingClientRect().width > width, before);
  await shoot(restored, 'changes-6-wide-commit');
  await commits.getByRole('button', { name: /first/ }).click();
  await opened(/first/).waitFor();
  assert.equal(await opened(/Add a note/).count(), 0);

  await rm(path.join(root, '.git'), { recursive: true });
  await show(after, restored, 'Uncommitted');
  await refresh(after, restored);
  await after.getByText('Not a Git repository').waitFor();
  await after.getByRole('button', { name: 'Initialize Git' }).click();
  await after.getByRole('button', { name: /^Commit/ }).first().waitFor();
});

test('Summary shows where the thread works and what its last turn did', { timeout: 60_000 }, async (context) => {
  const [projectId, sessionId, secondId] = [randomUUID(), randomUUID(), randomUUID()];
  const { application, page } = await launchWorkbench(context, false, false, {
    prepareProfile: async (profile) => {
      await filesProfile(projectId, sessionId, secondId)(profile);
      const root = path.join(profile, 'source');
      const git = (...args: string[]) => execFileSync('git', ['-C', root, '-c', 'user.name=Test', '-c', 'user.email=test@example.invalid',
        '-c', 'commit.gpgsign=false', ...args], { stdio: 'ignore' });
      git('init', '--quiet');
      git('add', '.');
      git('commit', '--quiet', '-m', 'first');
      git('checkout', '--quiet', '-b', 'summary-work');
      await writeFile(path.join(root, 'notes', 'new.txt'), 'A new note');
    },
  });
  await application.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0]?.setContentSize(1280, 800));
  await openThread(page, 'Files conversation', 'saved draft');
  await page.getByRole('button', { name: 'Collapse right sidebar', exact: true }).click();
  const toggle = page.getByRole('button', { name: 'Summary', exact: true });
  assert.equal(await toggle.getAttribute('aria-expanded'), 'false');
  await toggle.click();
  const card = page.getByRole('region', { name: 'Summary', exact: true });
  const folders = card.getByRole('list', { name: 'Folders' });
  await folders.getByText('summary-work', { exact: true }).waitFor();
  assert.equal(await folders.getByRole('listitem').count(), 1);
  await card.getByText('Mock', { exact: true }).waitFor();
  await card.getByRole('button', { name: 'Review 1 uncommitted file' }).waitFor();
  // The project's folders open together, here in the file manager. An editor is never started by a test.
  await application.evaluate(({ shell }) => {
    shell.showItemInFolder = (shown) => { (globalThis as { shown?: string }).shown = shown; };
  });
  await card.getByRole('button', { name: 'Choose editor' }).click();
  await page.getByRole('menuitem', { name: 'Editor settings' }).waitFor();
  await page.getByRole('menuitem', { name: /^Show in/ }).click();
  let shown: string | undefined;
  for (let tries = 0; !shown && tries < 50; tries++) {
    await delay(100);
    shown = await application.evaluate(() => (globalThis as { shown?: string }).shown);
  }
  assert.equal(path.basename(shown ?? ''), 'source');
  // With the right sidebar shut there is room, so the chat moves over and the card covers none of it.
  const [composer, bounds] = [await page.getByRole('textbox', { name: 'Message' }).boundingBox(), await card.boundingBox()];
  assert.ok(composer && bounds && composer.x + composer.width <= bounds.x);

  await page.getByRole('combobox', { name: 'Scenario' }).click();
  await page.getByRole('option', { name: 'Tool activity', exact: true }).click();
  await page.getByRole('textbox', { name: 'Message' }).fill('edit something');
  await page.getByRole('button', { name: 'Send message' }).click();
  // Waiting on an answer puts a dot on the button; the answer itself stays in the chat.
  await page.getByRole('button', { name: 'Summary, waiting for you', exact: true }).waitFor();
  assert.equal(await card.getByRole('button', { name: 'Allow once' }).count(), 0);
  const progress = card.getByRole('region', { name: 'Progress' });
  await progress.getByText('Needs you').waitFor();
  await progress.getByRole('button', { name: /Answer$/ }).click();
  await page.waitForFunction(() => document.activeElement?.getAttribute('aria-label') === 'Approval required');
  await page.getByRole('button', { name: 'Allow once' }).click();
  await progress.getByText('Finished').waitFor();
  // Every row hangs on one grid: its icon in one column and its text in the next.
  const columns = await card.locator('[data-row]').evaluateAll((rows) => rows.map((row) => {
    const [icon, text] = [row.querySelector('[data-row-icon]'), row.querySelector('[data-row-text]')];
    return [Math.round(icon!.getBoundingClientRect().left), Math.round(text!.getBoundingClientRect().left)].join(':');
  }));
  assert.ok(columns.length > 3);
  assert.deepEqual([...new Set(columns)], [columns[0]]);
  // Section labels start where the icons do.
  const labels = await card.getByRole('heading', { level: 3 }).evaluateAll((all) => all.map((label) =>
    Math.round(label.firstElementChild!.getBoundingClientRect().left)));
  assert.deepEqual([...new Set(labels)], [Number(columns[0]!.split(':')[0])]);
  const changes = card.getByRole('region', { name: 'Changes', exact: false });
  await changes.getByRole('button', { name: /sample\.test\.ts/ }).waitFor();
  assert.match(await changes.getByRole('heading').textContent() ?? '', /Changes\s*\+2\s*−1/);
  // The file it read is the one it changed, so it is not listed again as a source.
  assert.equal(await card.getByRole('region', { name: 'Sources' }).count(), 0);

  await changes.getByRole('button', { name: /^Review/ }).click();
  const pane = sidePane(page);
  await pane.getByRole('tab', { name: 'Changes', exact: true }).and(page.locator('[aria-selected="true"]')).waitFor();
  await pane.getByRole('button', { name: 'Changes shown: Uncommitted' }).waitFor();
  await pane.getByRole('button', { name: 'notes/new.txt, added' }).waitFor();

  // Escape closes it and gives focus back to its button.
  await changes.getByRole('button', { name: /sample\.test\.ts/ }).focus();
  await page.keyboard.press('Escape');
  await card.waitFor({ state: 'detached' });
  await page.waitForFunction(() => document.activeElement?.id === 'thread-summary-toggle');
});

test('Summary on a new thread shows where the agent would work', { timeout: 60_000 }, async (context) => {
  const [projectId, sessionId, secondId] = [randomUUID(), randomUUID(), randomUUID()];
  const { application, page } = await launchWorkbench(context, false, false, { prepareProfile: filesProfile(projectId, sessionId, secondId) });
  await application.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0]?.setContentSize(1280, 800));
  await page.locator('#workbench-sidebar').getByRole('button', { name: 'New thread', exact: true }).click();
  await page.getByRole('heading', { name: /^What’s next/ }).waitFor();
  await page.getByRole('button', { name: 'Summary', exact: true }).click();
  const card = page.getByRole('region', { name: 'Summary', exact: true });
  await card.getByText('Mock', { exact: true }).waitFor();
  assert.equal(await card.getByRole('region', { name: 'Progress' }).count(), 0);
  // Without a project there is no folder to show or open.
  assert.equal(await card.getByRole('list', { name: 'Folders' }).count(), 0);
  assert.equal(await card.getByRole('button', { name: 'Choose editor' }).count(), 0);
  await page.getByRole('button', { name: 'New thread in File project' }).click();
  await card.getByRole('list', { name: 'Folders' }).getByText('source', { exact: true }).waitFor();
  await card.getByRole('button', { name: 'Choose editor' }).waitFor();
  await page.getByRole('textbox', { name: 'Message' }).fill('Hello');
  await page.getByRole('button', { name: 'Send message' }).click();
  await card.getByRole('region', { name: 'Progress' }).getByText('Finished').waitFor();
});

test('the side pane fills the window up to the left sidebar and comes back', { timeout: 40_000 }, async (context) => {
  const { application, page } = await launchWorkbench(context);
  const resize = async (width: number, height: number) => {
    await application.evaluate(({ BrowserWindow }, size) => BrowserWindow.getAllWindows()[0]?.setContentSize(size.width, size.height), { width, height });
    await page.waitForFunction((size) => window.innerWidth === size.width, { width });
  };
  await resize(1280, 800);
  const composer = page.getByRole('region', { name: 'Message composer' });
  await page.getByRole('button', { name: 'New thread', exact: true }).click();
  await composer.getByRole('textbox', { name: 'Message' }).fill('Long line\n'.repeat(45).trim());
  await composer.getByRole('button', { name: 'Send message', exact: true }).click();
  await page.getByRole('status').filter({ hasText: 'Response complete.' }).waitFor();

  const pane = sidePane(page);
  const main = page.locator('.workspace-main');
  const divider = page.getByRole('separator', { name: 'Resize right sidebar' });
  const fullButton = pane.getByRole('button', { name: 'Full view', exact: true });
  const exitButton = pane.getByRole('button', { name: 'Exit full view' });
  const width = () => pane.evaluate((element) => element.getBoundingClientRect().width);
  const inert = () => main.evaluate((element) => element.hasAttribute('inert'));
  const log = page.getByRole('log', { name: 'Agent conversation' });
  await log.hover();
  await page.mouse.wheel(0, -300);
  await delay(300);
  const scrolled = await log.evaluate((element) => element.scrollTop);
  const docked = await width();

  const sidebarEdge = await page.locator('#workbench-sidebar').evaluate((element) => element.getBoundingClientRect().width);
  const sidebar = page.getByRole('region', { name: 'Home sidebar' });
  const sidebarInert = () => sidebar.evaluate((element) => element.hasAttribute('inert'));
  // Records the slides the pane plays, which only a pointer starts.
  await page.evaluate(() => {
    const slides = (window as unknown as { slides: number });
    slides.slides = 0;
    const animate = Element.prototype.animate;
    Element.prototype.animate = function (frames, options) {
      if (this.id === 'home-utility' && Array.isArray(frames) && frames.some((frame) => 'clipPath' in frame)) slides.slides++;
      return animate.call(this, frames, options);
    };
  });
  const slides = () => page.evaluate(() => (window as unknown as { slides: number }).slides);
  const settled = () => page.waitForFunction(() => !document.getElementById('home-utility')?.getAnimations().length
    && !document.querySelector('.pane-edge'));
  const focused = (button: Locator) => button.and(page.locator(':focus')).waitFor();
  const leftDivider = page.getByRole('separator', { name: 'Resize left sidebar' });
  await fullButton.press('Enter');
  await focused(exitButton);
  assert.equal(await width(), 1280 - sidebarEdge);
  assert.equal(await inert(), true);
  // The section sidebar stays in view and usable. Its divider would lie on the pane's, so it goes.
  assert.equal(await sidebarInert(), false);
  assert.equal(await leftDivider.count(), 0);
  // Shut the sidebar and the pane reaches the rail, leaving the toggle in view to bring it back.
  await page.getByRole('button', { name: 'Collapse left sidebar' }).click();
  assert.equal(await width(), 1280);
  const toolbarEnd = await page.locator('.sidebar-toolbar').evaluate((element) => element.getBoundingClientRect().right);
  const tabsStart = await page.locator('#home-utility [data-slot="pane-header"] button').first()
    .evaluate((element) => element.getBoundingClientRect().left);
  assert.ok(tabsStart >= toolbarEnd, `pane header starts at ${tabsStart}, under the toolbar ending at ${toolbarEnd}`);
  await page.getByRole('button', { name: 'Expand left sidebar' }).click({ timeout: 2000 });
  assert.equal(await width(), 1280 - sidebarEdge);
  await exitButton.focus();
  await page.keyboard.press('Escape');
  await focused(fullButton);
  await leftDivider.waitFor();
  assert.equal(await width(), docked);
  assert.equal(await inert(), false);
  assert.equal(await log.evaluate((element) => element.scrollTop), scrolled);
  assert.equal(await slides(), 0);

  await fullButton.click();
  await exitButton.waitFor();
  assert.equal(await slides(), 1);
  await settled();
  await exitButton.click();
  await fullButton.waitFor();
  assert.equal(await slides(), 2);
  await settled();
  assert.equal(await width(), docked);
  // A press during a slide is not lost.
  await fullButton.click();
  await exitButton.click();
  await fullButton.waitFor();
  await page.waitForFunction((expected) => document.getElementById('home-utility')?.getBoundingClientRect().width === expected, docked);

  await divider.press('End');
  await exitButton.waitFor();
  await divider.press('Enter');
  await fullButton.waitFor();
  assert.equal(await width(), docked);

  const drag = async (x: number) => {
    const box = await divider.boundingBox();
    assert.ok(box);
    await page.mouse.move(box.x + box.width / 2, box.y + 300);
    await page.mouse.down();
    await page.mouse.move(x, box.y + 300, { steps: 8 });
    await page.mouse.up();
  };
  // The pane follows the pointer past its widest docked width, and says when letting go will fill.
  const hint = page.getByText('Release for full view');
  const hold = async (x: number) => {
    const box = await divider.boundingBox();
    assert.ok(box);
    await page.mouse.move(box.x + box.width / 2, box.y + 300);
    await page.mouse.down();
    await page.mouse.move(x, box.y + 300, { steps: 8 });
  };
  const widest = 1280 - sidebarEdge - 360;
  await hold(sidebarEdge + 250);
  assert.ok(Math.abs(await width() - (1280 - sidebarEdge - 250)) <= 6);
  assert.ok(await width() > widest);
  assert.equal(await hint.count(), 0);
  await page.mouse.move(sidebarEdge + 100, 300);
  await hint.waitFor();
  // Let go short of that and the pane settles back to the widest width.
  await page.mouse.move(sidebarEdge + 250, 300);
  await hint.waitFor({ state: 'detached' });
  await page.mouse.up();
  await page.waitForFunction((expected) => document.getElementById('home-utility')?.getBoundingClientRect().width === expected, widest);
  assert.equal(await inert(), false);

  await drag(sidebarEdge + 100);
  await exitButton.waitFor();
  assert.equal(await width(), 1280 - sidebarEdge);
  await drag(700);
  await fullButton.waitFor();
  assert.ok(Math.abs(await width() - 580) <= 6);

  // With the sidebar in view another thread can be opened, and full view stays.
  await fullButton.click();
  await exitButton.waitFor();
  await page.getByRole('button', { name: 'New thread', exact: true }).click();
  await page.getByRole('textbox', { name: 'Message' }).waitFor({ state: 'attached' });
  await exitButton.waitFor();
  assert.equal(await width(), 1280 - sidebarEdge);
  await exitButton.click();
  await fullButton.waitFor();

  // Escape closes an open menu before it leaves full view.
  await fullButton.click();
  await pane.getByRole('button', { name: 'Add to the side pane' }).click();
  await page.getByRole('menuitem', { name: 'Files' }).waitFor();
  await page.keyboard.press('Escape');
  await page.getByRole('menuitem', { name: 'Files' }).waitFor({ state: 'hidden' });
  assert.equal(await exitButton.isVisible(), true);

  // A window too narrow to dock the pane ends full view, and it does not come back.
  await resize(900, 700);
  assert.equal(await inert(), false);
  assert.equal(await fullButton.count(), 0);
  await resize(1280, 800);
  // Narrowing shut the pane, and widening does not bring it back by itself.
  await page.getByRole('button', { name: 'Expand right sidebar' }).click();
  await fullButton.waitFor();
  assert.equal(await inert(), false);

  // A very wide window stops the divider at the widest width that can be saved. A draft keeps
  // its width in the layout store, which refuses a wider one, and everything with it, next launch.
  // The emulated viewport outlasts real window resizes, so this stays last.
  await page.getByRole('button', { name: 'New thread', exact: true }).click();
  await page.setViewportSize({ width: 2560, height: 800 });
  // The splitter measures itself again before the divider is where it looks.
  await delay(300);
  await drag(500);
  await settled();
  assert.equal(await width(), 1600);
  assert.equal(await page.evaluate(() => Object.values(localStorage)
    .map((value) => (JSON.parse(value) as { state?: { sidebarWidths?: { right?: number } } }).state?.sidebarWidths?.right)
    .find((right) => right !== undefined)), 1600);
});
