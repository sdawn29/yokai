import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { test } from 'node:test';
import { macWindowChrome } from '@yokai/workbench-contract';
import { launchWorkbench } from './workbench';

test('Yokai mark and Outfit wordmark sit in the sidebar footer', { timeout: 30_000 }, async (context) => {
  const { page } = await launchWorkbench(context);
  const toolbar = page.locator('.sidebar-toolbar');
  const brand = page.locator('#workbench-sidebar footer').getByRole('img', { name: 'Yokai' });
  await brand.waitFor();
  assert.equal((await brand.textContent())?.trim(), 'yokai');
  // The mark is drawn in the text color, so it needs no second asset for another theme.
  assert.deepEqual(await brand.locator('svg').evaluate((mark) => {
    const { width, height } = mark.getBoundingClientRect();
    return { width, height, fill: getComputedStyle(mark).fill === getComputedStyle(mark.parentElement!).color };
  }), { width: 20, height: 20, fill: true });
  assert.equal(await brand.evaluate(async (wordmark) => {
    const { fontFamily, fontWeight, fontSize } = getComputedStyle(wordmark);
    const faces = await document.fonts.load(`${fontWeight} ${fontSize} ${fontFamily}`, 'yokai');
    return faces.some((face) => face.family === 'Outfit' && face.weight === '700' && face.status === 'loaded');
  }), true);
  assert.equal(await toolbar.getByRole('img', { name: 'Yokai' }).count(), 0);

  // Hiding the sidebar takes the footer with it, and leaves a way back and a new thread.
  await toolbar.getByRole('button', { name: 'Collapse left sidebar' }).press('Space');
  await brand.waitFor({ state: 'hidden' });
  await toolbar.getByRole('button', { name: 'New thread' }).waitFor();
  await toolbar.getByRole('button', { name: 'Expand left sidebar' }).press('Space');
  await brand.waitFor();
});

test('sidebar footer and history controls remain usable when collapsed', { timeout: 30_000 }, async (context) => {
  const { application, page } = await launchWorkbench(context);
  const button = (name: string) => page.getByRole('button', { name, exact: true });
  const heading = (name: string) => page.getByRole('heading', { name, exact: true });
  const sidebar = page.getByRole('complementary', { name: 'Workbench sidebar' });
  const footer = sidebar.locator('footer');
  const settings = footer.getByRole('link', { name: 'Settings' });

  await heading('New thread').waitFor();
  if (process.platform === 'darwin') {
    const chrome = await application.evaluate(({ BrowserWindow }) => {
      const owner = BrowserWindow.getAllWindows()[0];
      if (!owner) throw new Error('Workbench window unavailable');
      return { lights: owner.getWindowButtonPosition(), offset: owner.getContentBounds().y - owner.getBounds().y };
    });
    assert.deepEqual(chrome.lights, macWindowChrome.trafficLightPosition);
    assert.equal(chrome.offset, 0);
    assert.equal(await page.locator('.workspace-header').evaluate((header) => header.getBoundingClientRect().top), 0);
  }
  assert.equal(await button('Back').isDisabled(), true);
  assert.equal(await button('Forward').isDisabled(), true);
  assert.equal(await footer.evaluate((element) =>
    element.getBoundingClientRect().bottom === element.parentElement?.getBoundingClientRect().bottom), true);

  const separator = page.getByRole('separator', { name: 'Resize left sidebar' });
  const appSections = sidebar.getByRole('navigation', { name: 'App sections' });
  const home = footer.getByRole('link', { name: 'Home', exact: true });
  assert.equal(await page.locator('.workspace-shell [title]').count(), 0);
  await home.hover();
  await page.getByRole('tooltip').filter({ hasText: 'Home' }).waitFor();
  await separator.press('ArrowRight');
  await appSections.getByRole('link', { name: 'Extensions', exact: true }).click();
  await heading('Extensions').waitFor();
  await settings.click();
  await heading('General').waitFor();
  await page.getByRole('navigation', { name: 'Settings pages' }).getByRole('link', { name: 'Appearance' }).click();
  await heading('Appearance').waitFor();
  await button('Reset sidebar widths').click();
  assert.equal(await button('Reset sidebar widths').isDisabled(), true);
  const utilityToggle = page.getByRole('switch', { name: 'Show Files on Home' });
  const sidebarToggle = page.getByRole('switch', { name: 'Show left sidebar' });
  await utilityToggle.press('Space');
  await sidebarToggle.press('Space');
  assert.equal(await utilityToggle.getAttribute('aria-checked'), 'false');
  assert.equal(await settings.isVisible(), false);
  assert.equal(await button('Expand left sidebar').isVisible(), true);
  assert.equal(await button('Back').count(), 0);
  const toggle = await button('Expand left sidebar').boundingBox();
  const title = await page.locator('.workspace-header').getByText('Settings', { exact: true }).boundingBox();
  const toolbar = await sidebar.locator('.sidebar-toolbar').boundingBox();
  const header = await page.locator('.workspace-header').boundingBox();
  assert.ok(toggle && title && toolbar && header);
  assert.ok(title.x >= toggle.x + toggle.width);
  assert.ok(header.x >= toolbar.x + toolbar.width, 'Workspace drag area must not overlap sidebar controls');

  await button('Expand left sidebar').click();
  await separator.waitFor();
  assert.equal(await sidebarToggle.getAttribute('aria-checked'), 'true');
  await button('Collapse left sidebar').click();
  assert.equal(await sidebarToggle.getAttribute('aria-checked'), 'false');
  await button('Expand left sidebar').click();

  await button('Back').click();
  await heading('General').waitFor();
  await button('Back').click();
  await heading('Extensions').waitFor();
  await button('Back').click();
  await heading('New thread').waitFor();
  assert.equal(await page.getByRole('complementary', { name: 'Additional windows' }).isVisible(), false);
  assert.equal(await button('Back').isDisabled(), true);
  await button('Forward').click();
  await heading('Extensions').waitFor();
  await button('Forward').click();
  await heading('General').waitFor();
  await button('Forward').click();
  await heading('Appearance').waitFor();
  assert.equal(await button('Forward').isDisabled(), true);

  // A hidden sidebar is peeked at with the keyboard and leaves the workspace where it was.
  await button('Collapse left sidebar').click();
  await page.keyboard.press(process.platform === 'darwin' ? 'Meta+Shift+B' : 'Control+Shift+B');
  await page.getByRole('region', { name: 'Settings sidebar' }).waitFor();
  assert.equal(await page.locator('.workspace-header').evaluate((element) => element.getBoundingClientRect().x), header.x);
  await page.keyboard.press('Escape');
  await page.getByRole('region', { name: 'Settings sidebar' }).waitFor({ state: 'hidden' });
});

test('macOS fullscreen reclaims the traffic-light inset in both sidebar layouts',
  { skip: process.platform !== 'darwin', timeout: 30_000 }, async (context) => {
    const { application, page } = await launchWorkbench(context);
    const toolbar = page.locator('.sidebar-toolbar');
    const title = page.getByRole('heading', { name: 'New thread', exact: true });
    const button = (name: string) => toolbar.getByRole('button', { name, exact: true });
    const left = async (name: string) => {
      const box = await button(name).boundingBox();
      assert.ok(box);
      return box.x;
    };
    const fullscreen = async (enabled: boolean) => {
      // Trigger Electron's window events without depending on a macOS Spaces animation in CI.
      await application.evaluate(({ BrowserWindow }, value) => {
        const owner = BrowserWindow.getAllWindows()[0];
        if (!owner) throw new Error('Workbench window unavailable');
        owner.emit(value ? 'enter-full-screen' : 'leave-full-screen');
      }, enabled);
      await page.locator(`.workspace-shell[data-fullscreen="${enabled}"]`).waitFor();
    };

    await title.waitFor();
    const windowedToggle = await left('Collapse left sidebar');
    const windowedBack = await left('Back');
    const windowedForward = await left('Forward');
    await fullscreen(true);
    assert.ok(await left('Collapse left sidebar') < windowedToggle);
    assert.equal(await left('Forward'), windowedForward);
    assert.equal(await left('Back'), windowedBack);

    await button('Collapse left sidebar').click();
    const fullscreenTitle = await title.boundingBox();
    assert.ok(fullscreenTitle);
    assert.ok(await left('Expand left sidebar') < windowedToggle);
    assert.equal(await button('Back').count(), 0);
    await fullscreen(false);
    const windowedTitle = await title.boundingBox();
    assert.ok(windowedTitle && windowedTitle.x > fullscreenTitle.x);
    assert.equal(await left('Expand left sidebar'), windowedToggle);
    await button('Expand left sidebar').click();
    assert.equal(await left('Back'), windowedBack);
  });

test('the thread menu sits before the header panels and reaches the thread from one place', { timeout: 40_000 }, async (context) => {
  const { application, page } = await launchWorkbench(context);
  await application.evaluate(({ clipboard }) => {
    clipboard.writeText = async (value) => { Reflect.set(clipboard, 'testCopy', value); };
  });
  const copied = () => application.evaluate(({ clipboard }) => Reflect.get(clipboard, 'testCopy') as string);
  const button = (name: string) => page.getByRole('button', { name, exact: true });
  const choose = async (name: string) => {
    await button('Thread actions').click();
    await page.getByRole('menuitem', { name, exact: true }).click();
  };
  await button('New thread').click();
  await page.getByRole('textbox', { name: 'Message' }).fill('Menu prompt');
  await button('Send message').click();
  await page.getByRole('status').filter({ hasText: 'Response complete.' }).waitFor();

  // The right sidebar starts open; shut it so that its button joins the header.
  await button('Collapse right sidebar').click();
  const left = async (name: string) => (await button(name).boundingBox())!.x;
  assert.ok(await left('Thread actions') < await left('Summary'));
  assert.ok(await left('Summary') < await left('Expand right sidebar'));

  await button('Thread actions').click();
  assert.deepEqual((await page.getByRole('menuitem').allInnerTexts()).map((text) => text.split('\n')[0]),
    ['New thread', 'Send follow-up', 'Rename', 'Pin', 'Mark unread', 'Review changes', 'Browse files', 'Copy last reply', 'Copy title', 'Archive', 'Delete thread']);
  assert.equal(await page.getByRole('menu').getByRole('separator').count(), 3);
  await page.keyboard.press('Escape');

  // The header drags the window, and Playwright's clicks do not feel that: a menu drawn inside it has to
  // give its pixels back, or a real pointer moves the window instead of choosing anything.
  const dragging = (selector: string) => page.locator(selector).evaluateAll((nodes) =>
    nodes.filter((node) => getComputedStyle(node).getPropertyValue('-webkit-app-region') === 'drag').length);
  await button('Thread actions').click();
  await page.getByRole('menu').waitFor();
  assert.equal(await dragging('[role="menu"], [role="menuitem"]'), 0);
  await page.keyboard.press('Escape');
  await choose('Delete thread');
  await page.getByRole('dialog', { name: 'Delete thread?' }).waitFor();
  assert.equal(await dragging('[role="dialog"], [role="dialog"] *'), 0);
  await page.keyboard.press('Escape');

  await choose('Copy title');
  assert.equal(await copied(), 'Menu prompt');
  await choose('Copy last reply');
  assert.match(await copied(), /Mock response complete/);

  await choose('Review changes');
  await page.getByRole('tab', { name: 'Changes', selected: true }).waitFor();
  await choose('Browse files');
  await page.getByRole('tab', { name: 'Files', selected: true }).waitFor();

  // Renaming, pinning and archiving show in the sidebar, and archiving can be undone.
  const sidebar = page.getByRole('region', { name: 'Home sidebar' });
  await choose('Rename');
  const rename = page.getByRole('dialog', { name: 'Rename thread' });
  await rename.getByRole('textbox', { name: 'Title' }).fill('Renamed thread');
  await rename.getByRole('button', { name: 'Rename' }).click();
  await sidebar.getByRole('link', { name: 'Renamed thread', exact: true }).waitFor();
  await choose('Pin');
  await sidebar.getByRole('region', { name: 'Pinned' }).getByRole('link', { name: 'Renamed thread', exact: true }).waitFor();
  await choose('Archive');
  await sidebar.getByRole('region', { name: 'Archived threads' }).waitFor();
  assert.equal(await sidebar.getByRole('link', { name: 'Renamed thread', exact: true }).count(), 0);
  await page.getByRole('button', { name: 'Undo' }).click();
  await sidebar.getByRole('region', { name: 'Pinned' }).getByRole('link', { name: 'Renamed thread', exact: true }).waitFor();

  await choose('New thread');
  await page.getByRole('heading', { name: 'Start a conversation' }).waitFor();
});

test('sidebar movement follows the motion preference without delaying focus', { timeout: 30_000 }, async (context) => {
  const { page } = await launchWorkbench(context);
  await page.getByRole('heading', { name: 'New thread' }).waitFor();
  const main = page.locator('.workspace-body');
  const toggle = async (action: string) => {
    const button = page.getByRole('button', { name: action + ' left sidebar', exact: true });
    await button.focus();
    await button.click();
    assert.ok(await page.locator('#workbench-sidebar [aria-controls="section-sidebar"]').evaluate((node) => node === document.activeElement));
  };
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await main.evaluate((node) => {
    const animate = node.animate.bind(node);
    node.animate = (frames, options) => {
      const animation = animate(frames, options);
      if (animation.id === 'workbench-change') node.setAttribute('data-observed-motion', 'true');
      return animation;
    };
  });
  await toggle('Collapse');
  assert.equal(await main.getAttribute('data-observed-motion'), 'true');
  await main.evaluate((node) => node.removeAttribute('data-observed-motion'));
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await toggle('Expand');
  assert.equal(await main.getAttribute('data-observed-motion'), null);
});

test('the eyes on a new conversation follow the pointer and blink', { timeout: 40_000 }, async (context) => {
  const { page } = await launchWorkbench(context);
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await page.getByRole('button', { name: 'New thread', exact: true }).click();
  await page.getByRole('heading', { name: 'Start a conversation' }).waitFor();
  const eyes = page.locator('[data-gaze]');
  const mark = (await page.locator('svg:has([data-gaze])').boundingBox())!;
  const middle = { x: mark.x + mark.width / 2, y: mark.y + mark.height / 2 };
  // Where the eyes are sent for a pointer at this spot. The event is sent and read in one step, so that the
  // real cursor, wherever it happens to be over the window, cannot move them in between.
  const gaze = (x: number, y: number) => eyes.evaluate((node: SVGGElement, at) => {
    window.dispatchEvent(new PointerEvent('pointermove', { clientX: at.x, clientY: at.y }));
    const [, horizontal = '0', vertical = '0'] = /translate\((-?[\d.e-]+)px, (-?[\d.e-]+)px\)/.exec(node.style.transform) ?? [];
    return { x: Number(horizontal), y: Number(vertical) };
  }, { x, y });
  const right = await gaze(middle.x + 300, middle.y);
  assert.ok(right.x > 1 && Math.abs(right.y) < 0.5, JSON.stringify(right));
  const left = await gaze(middle.x - 300, middle.y);
  assert.ok(left.x < -1, JSON.stringify(left));
  const up = await gaze(middle.x, middle.y - 300);
  assert.ok(up.y < -1 && Math.abs(up.x) < 0.5, JSON.stringify(up));
  const blink = () => eyes.locator('g').evaluate((node) => getComputedStyle(node).animationName);
  assert.equal(await blink(), 'spirit-idle-blink');

  // With motion turned down the eyes rest and stay open.
  await page.emulateMedia({ reducedMotion: 'reduce' });
  assert.deepEqual(await gaze(middle.x + 300, middle.y), { x: 0, y: 0 });
  assert.equal(await blink(), 'none');
});

test('a narrow window keeps the composer and the side pane on screen', { timeout: 40_000 }, async (context) => {
  const { application, page } = await launchWorkbench(context);
  const composer = page.getByRole('region', { name: 'Message composer' });
  const utility = page.getByRole('complementary', { name: 'Additional windows' });
  await page.getByRole('button', { name: 'New thread', exact: true }).click();
  await composer.getByRole('textbox', { name: 'Message' }).fill('Long line\n'.repeat(45).trim());
  await composer.getByRole('button', { name: 'Send message', exact: true }).click();
  await page.getByRole('status').filter({ hasText: 'Response complete.' }).waitFor();
  for (const [width, height] of [[760, 560], [959, 700], [1180, 770]] as const) {
    await application.evaluate(({ BrowserWindow }, size) => BrowserWindow.getAllWindows()[0]?.setContentSize(size.width, size.height), { width, height });
    await page.waitForFunction((size) => window.innerWidth === size.width && window.innerHeight === size.height, { width, height });
    const input = await composer.boundingBox();
    const pane = await utility.boundingBox();
    assert.ok(input && pane);
    assert.ok(input.y + input.height <= height, `composer ends at ${input.y + input.height} in a ${width}x${height} window`);
    // The pane stays on the right: docked in a wide window, over the conversation in a narrow one.
    assert.ok(pane.y <= 1 && Math.abs(pane.height - height) <= 1 && Math.abs(pane.x + pane.width - width) <= 1 && pane.x > 48,
      `side pane ${pane.x},${pane.y} ${pane.width}x${pane.height} in a ${width}x${height} window`);
    assert.equal(await page.evaluate(() => document.documentElement.scrollHeight), height);
  }
  await application.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0]?.setContentSize(760, 560));
  await page.waitForFunction(() => window.innerWidth === 760);
  await utility.getByRole('button', { name: 'Collapse right sidebar' }).click();
  await utility.waitFor({ state: 'hidden' });
  await composer.getByRole('textbox', { name: 'Message' }).click();
  await page.getByRole('button', { name: 'Expand right sidebar' }).click();
  await utility.waitFor();

  await page.setViewportSize({ width: 1800, height: 900 });
  const wide = await composer.boundingBox();
  const turn = await page.getByRole('article', { name: 'Conversation turn' }).boundingBox();
  assert.ok(wide && turn);
  assert.equal(wide.width, 768);
  assert.equal(turn.width, wide.width);
  assert.equal(turn.x, wide.x);
});

test('control icon masks load under the content security policy', { timeout: 30_000 }, async (context) => {
  const { page } = await launchWorkbench(context);
  const blocked: string[] = [];
  page.on('console', (message) => { if (message.text().includes('img-src')) blocked.push(message.text().slice(0, 100)); });
  // A thread's scenario select asks for the chevron mask even though the trigger hides it.
  await page.getByRole('button', { name: 'New thread', exact: true }).click();
  await page.getByRole('textbox', { name: 'Message' }).fill('Icons');
  await page.getByRole('button', { name: 'Send message', exact: true }).click();
  await page.getByRole('combobox', { name: 'Scenario' }).click();
  await page.getByRole('option', { name: 'Reply', exact: true }).waitFor();

  // Most masks have no control on screen, so load each one the way a stylesheet would.
  const unloaded = await page.evaluate(async () => {
    const failed: string[] = [];
    for (const name of ['chevron', 'check', 'minus', 'plus', 'x']) {
      const value = getComputedStyle(document.documentElement).getPropertyValue('--ui-icon-' + name);
      const image = new Image();
      image.src = /url\(\s*(["']?)(.*?)\1\s*\)/s.exec(value)?.[2] ?? '';
      await image.decode().catch(() => failed.push(name));
    }
    return failed;
  });
  assert.deepEqual(unloaded, []);
  assert.deepEqual(blocked, []);
});

test('the sidebar lists threads by project with one status each, and finds them as you type', { timeout: 40_000 }, async (context) => {
  const projectId = randomUUID();
  const hour = 3_600_000;
  const saved = (title: string, age: number, more: { status?: string; unread?: boolean; projectId?: string } = {}) => ({
    id: randomUUID(), title, provider: 'mock', projectId: more.projectId, unread: more.unread, turns: [
      { id: randomUUID(), prompt: title, response: 'Done.', status: more.status ?? 'completed', startedAt: Date.now() - age * hour, elapsedMs: 1000 },
    ],
  });
  const { page } = await launchWorkbench(context, false, false, {
    async prepareProfile(directory) {
      const workbench = path.join(directory, 'workbench');
      await mkdir(workbench);
      await writeFile(path.join(workbench, 'projects.json'), JSON.stringify({
        version: 2, projects: [{ id: projectId, name: 'Paper', folders: [{ id: randomUUID(), root: directory }] }],
      }));
      // Saved oldest first, as the service does.
      await writeFile(path.join(workbench, 'threads.json'), JSON.stringify({ version: 2, sessions: [
        saved('Oldest', 90, { projectId }), saved('Older', 80, { projectId }), saved('Failed run', 70, { projectId, status: 'failed' }),
        saved('Middle', 60, { projectId }), saved('Reply waiting', 50, { projectId, unread: true }), saved('Newer', 40, { projectId }),
        saved('Newest', 30, { projectId }), saved('Loose thread', 20),
      ] }));
    },
  });
  const project = page.getByRole('group', { name: 'Paper', exact: true });
  const rows = project.locator('[data-thread]');
  const titles = () => rows.locator('[data-title]').allInnerTexts();
  await project.getByRole('link', { name: 'Newest', exact: true }).waitFor();
  // Most urgent first, then the newest. Finished threads past the third wait behind a button.
  assert.deepEqual(await titles(), ['Failed run', 'Reply waiting', 'Newest', 'Newer', 'Middle']);
  assert.deepEqual(await rows.evaluateAll((items) => items.map((item) => item.querySelector<HTMLElement>('[data-status]')?.dataset.status ?? '')),
    ['failed', 'unread', '', '', '']);
  await project.getByRole('button', { name: 'Show 2 more' }).click();
  assert.equal((await titles()).at(-1), 'Oldest');
  await page.getByRole('group', { name: 'No project', exact: true }).getByRole('link', { name: 'Loose thread', exact: true }).waitFor();

  // Closed, the project carries its most urgent status.
  const toggle = project.getByRole('button', { name: 'Paper', exact: true });
  await toggle.click();
  await toggle.and(page.locator('[aria-description="Failed"]')).waitFor();
  await toggle.locator('[data-status="failed"]').waitFor();
  // The library's own chevron would sit under the New thread button.
  assert.equal(await toggle.evaluate((element) => getComputedStyle(element, '::after').display), 'none');

  const find = page.getByRole('searchbox', { name: 'Find a thread' });
  await toggle.press('/');
  await find.and(page.locator(':focus')).waitFor();
  await page.keyboard.type('new');
  // A match in a closed project shows.
  assert.deepEqual(await titles(), ['Newest', 'Newer']);
  assert.equal(await page.getByRole('link', { name: 'Loose thread', exact: true }).count(), 0);
  await page.keyboard.press('ArrowDown');
  await project.getByRole('link', { name: 'Newest', exact: true }).and(page.locator(':focus')).waitFor();
  await find.press('Enter');
  await page.getByRole('heading', { name: 'Newest', level: 1 }).waitFor();
  assert.equal(await find.inputValue(), '');
  assert.equal(await toggle.getAttribute('aria-expanded'), 'false');

  await find.fill('nothing like it');
  await page.getByText('No threads match', { exact: true }).waitFor();
  await page.getByRole('button', { name: 'Search messages' }).click();
  const search = page.getByRole('dialog', { name: 'Search', exact: true });
  assert.equal(await search.getByRole('combobox').inputValue(), 'nothing like it');
  await page.keyboard.press('Escape');
  await search.waitFor({ state: 'hidden' });
  await find.press('Escape');
  assert.equal(await find.inputValue(), '');
});
