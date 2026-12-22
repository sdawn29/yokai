import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import path from 'node:path';
import { test } from 'node:test';
import { chromium } from 'playwright-core';
import type { Locator } from 'playwright-core';
import axe from 'axe-core';

async function assertTranslucent(surface: Locator, maxAlpha = 254) {
  const { alpha, blur } = await surface.evaluate((element) => {
    const style = getComputedStyle(element);
    const context = document.createElement('canvas').getContext('2d')!;
    context.fillStyle = style.backgroundColor;
    context.fillRect(0, 0, 1, 1);
    return { alpha: context.getImageData(0, 0, 1, 1).data[3]!, blur: style.backdropFilter };
  });
  assert.ok(alpha > 0 && alpha <= maxAlpha);
  assert.match(blur, /blur\(/);
}

const mime: Record<string, string> = {
  '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript',
  '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml',
};

test('built stories support keyboard navigation and pass component accessibility checks', { timeout: 40000 }, async (context) => {
  const root = path.resolve('dist/storybook');
  const server = createServer((request, response) => {
    const location = new URL(request.url ?? '/', 'http://127.0.0.1').pathname;
    const file = path.resolve(root, '.' + location);
    if (!file.startsWith(root + path.sep)) { response.writeHead(404).end(); return; }
    void readFile(file).then(
      (bytes) => response.writeHead(200, { 'Content-Type': mime[path.extname(file)] ?? 'application/octet-stream' }).end(bytes),
      () => response.writeHead(404).end(),
    );
  });
  await new Promise<void>((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', resolve);
  });
  context.after(() => new Promise<void>((resolve) => server.close(() => resolve())));
  const address = server.address();
  assert.ok(address && typeof address === 'object');
  const origin = 'http://127.0.0.1:' + address.port;

  const browser = await chromium.launch({ channel: 'chrome', chromiumSandbox: true });
  context.after(() => browser.close());
  const page = await browser.newPage();
  page.setDefaultTimeout(7000);

  async function open(id: string, target = page) {
    // Run axe explicitly after each interaction so Storybook cannot start a competing audit.
    await target.goto(origin + '/iframe.html?id=' + id + '&viewMode=story&globals=a11y.manual:!true');
  }
  async function audit(selector = '#storybook-root') {
    await page.addScriptTag({ content: axe.source });
    const violations = await page.evaluate(async (scope) => {
      const audit = Reflect.get(window, 'axe') as Pick<typeof axe, 'run'>;
      const report = await audit.run(scope, {
        runOnly: { type: 'tag', values: ['wcag2a', 'wcag2aa', 'wcag21aa'] },
      });
      return report.violations.map(({ id, description }) => ({ id, description }));
    }, selector);
    assert.deepEqual(violations, []);
  }

  async function assertNoOutline(control: ReturnType<typeof page.locator>) {
    assert.deepEqual(await control.evaluate((element) => {
      const { backgroundImage, outlineStyle } = getComputedStyle(element);
      return { backgroundImage, outlineStyle };
    }), { backgroundImage: 'none', outlineStyle: 'none' });
  }

  async function assertFocusFill(control: Locator) {
    await assertNoOutline(control);
    assert.ok(await control.evaluate(element => {
      const style = getComputedStyle(element);
      const context = document.createElement('canvas').getContext('2d')!;
      context.fillStyle = style.backgroundColor;
      return context.fillStyle === style.getPropertyValue('--color-edge').trim();
    }), 'Keyboard focus should use the edge fill');
  }

  function inputSurface(control: Locator) {
    return control.evaluate((element) => {
      const { backgroundColor, backgroundImage, outlineStyle, outlineWidth } = getComputedStyle(element);
      return { backgroundColor, backgroundImage, outlineStyle, outlineWidth: outlineStyle === 'none' ? '0px' : outlineWidth };
    });
  }

  async function waitForInputOutlineFade(control: Locator) {
    await control.evaluate(async (element) => {
      const fades = element.getAnimations().filter((animation) =>
        animation instanceof CSSAnimation && animation.animationName === 'ui-input-focus-fade');
      await Promise.all(fades.map((fade) => fade.finished));
    });
  }

  await open('controls-textarea-field--invalid');
  const field = page.getByRole('textbox', { name: 'JSON input' });
  await field.waitFor();
  assert.ok(await field.getAttribute('aria-describedby'));
  await field.press('Tab');
  const unfocusedField = await inputSurface(field);
  await page.keyboard.press('Shift+Tab');
  await field.and(page.locator(':focus-visible')).waitFor();
  assert.equal(unfocusedField.outlineStyle, 'none');
  assert.deepEqual(await inputSurface(field), { ...unfocusedField, outlineStyle: 'solid', outlineWidth: '1px' });
  await field.press('x');
  await field.and(page.locator(':focus')).waitFor();
  assert.equal(await field.evaluate((element) => getComputedStyle(element).animationDuration), '0.15s');
  await waitForInputOutlineFade(field);
  assert.deepEqual(await inputSurface(field), unfocusedField);
  await audit();

  // Buttons stay flat: a fill and no border, danger as a soft tint, and a disabled button keeps its shape.
  const buttonLook = () => page.getByRole('button').first().evaluate((element) => {
    const { backgroundColor, borderTopWidth, color, opacity } = getComputedStyle(element);
    return { backgroundColor, borderTopWidth, color, opacity };
  });
  await open('controls-button--secondary');
  assert.deepEqual(await buttonLook(), { backgroundColor: 'rgb(37, 37, 37)', borderTopWidth: '0px', color: 'rgb(242, 242, 242)', opacity: '1' });
  await audit();
  await open('controls-button--danger');
  assert.deepEqual(await buttonLook(), { backgroundColor: 'rgba(232, 147, 140, 0.14)', borderTopWidth: '0px', color: 'rgb(238, 154, 147)', opacity: '1' });
  await audit();
  await open('controls-button--disabled');
  assert.deepEqual(await buttonLook(), { backgroundColor: 'rgb(236, 236, 236)', borderTopWidth: '0px', color: 'rgb(20, 20, 20)', opacity: '0.5' });

  await open('layout-panel-tabs--utility-tabs');
  const firstTab = page.getByRole('tab', { name: 'Browser' });
  const secondTab = page.getByRole('tab', { name: 'Files' });
  await firstTab.waitFor();
  const selection = page.locator('[data-slot="tabs-indicator"][data-visible]');
  await selection.waitFor();
  await firstTab.focus();
  await page.keyboard.press('ArrowRight');
  await page.getByText('README.md').waitFor();
  assert.equal(await secondTab.getAttribute('aria-selected'), 'true');
  assert.equal(await secondTab.evaluate((element) => getComputedStyle(element).borderBottomWidth), '0px');
  await page.waitForFunction(() => {
    const selected = document.querySelector('[role="tab"][aria-selected="true"]')?.getBoundingClientRect();
    const marker = document.querySelector('[data-slot="tabs-indicator"]')?.getBoundingClientRect();
    return selected && marker && Math.abs(selected.x - marker.x) < 1 && Math.abs(selected.width - marker.width) < 1;
  });
  await audit();

  await open('controls-command-menu--empty');
  const trigger = page.getByRole('button', { name: 'Open commands' });
  await trigger.click();
  const search = page.getByRole('combobox', { name: 'Search commands' });
  await search.waitFor();
  await assertTranslucent(page.getByRole('dialog', { name: 'Search' }));
  await audit('[role="dialog"]');
  await page.keyboard.press('Escape');
  await search.waitFor({ state: 'hidden' });
  assert.equal(await trigger.evaluate((element) => element === document.activeElement), true);

  await open('controls-command-menu--ready');
  await trigger.click();
  assert.equal(await search.evaluate((element) => {
    const command = element.closest('[data-slot="command"]');
    return Boolean(command?.parentElement && command.clientWidth === command.parentElement.clientWidth);
  }), true);
  await search.fill('unmatched query');
  await page.getByText('No matching commands.', { exact: true }).waitFor();
  await search.fill('example.hello.greet');
  const command = page.getByRole('option', { name: /Say hello/ });
  await command.getByText('Hello Yokai', { exact: true }).waitFor();
  await command.hover();
  assert.equal(await command.getAttribute('title'), null);
  await assertNoOutline(command);
  await search.press('ArrowDown');
  await assertFocusFill(command);
  await audit('[role="dialog"]');
  await search.press('Enter');
  await page.getByRole('status').getByText('Selected example.hello.greet').waitFor();
  assert.equal(await trigger.evaluate((element) => element === document.activeElement), true);

  await open('controls-command-menu--agent-interaction');
  await page.getByRole('status').getByText('Selected example.hello.greet').waitFor();

  await open('controls-modal--form');
  const openModal = page.getByRole('button', { name: 'New project' });
  await openModal.click();
  const modal = page.getByRole('dialog', { name: 'New project' });
  const name = modal.getByRole('textbox', { name: 'Project name' });
  await name.waitFor();
  assert.equal(await name.evaluate((element) => element === document.activeElement), true);
  await assertTranslucent(modal);
  await audit('[role="dialog"]');
  await page.keyboard.press('Escape');
  await modal.waitFor({ state: 'hidden' });
  assert.equal(await openModal.evaluate((element) => element === document.activeElement), true);

  await open('controls-select--project');
  const scope = page.getByRole('combobox', { name: 'Project' });
  assert.equal(await scope.evaluate((element) => getComputedStyle(element, '::after').content), 'none');
  assert.equal(await scope.getAttribute('title'), null);
  await scope.click();
  const research = page.getByRole('option', { name: 'Research workspace' });
  await research.hover();
  await research.and(page.locator('[data-highlighted]')).waitFor();
  await assertNoOutline(research);
  await assertTranslucent(page.getByRole('listbox'));
  await audit('[role="listbox"]');
  await page.keyboard.press('Escape');
  await scope.press('Enter');
  await page.keyboard.press('ArrowDown');
  await research.and(page.locator('[data-highlighted]')).waitFor();
  await assertFocusFill(research);
  await page.keyboard.press('Enter');
  await scope.getByText('Research workspace').waitFor();

  await open('controls-tabbed-picker--models');
  const picker = page.getByRole('button', { name: 'Model', exact: true });
  const pickerDialog = page.getByRole('dialog', { name: 'Model', exact: true });
  const pickerSearch = pickerDialog.getByRole('combobox', { name: 'Search agents or models' });
  await picker.press('Enter');
  await pickerSearch.waitFor();
  assert.equal(await pickerSearch.evaluate((element) => element === document.activeElement), true);
  await assertTranslucent(pickerDialog);
  const cursorTab = pickerDialog.getByRole('tab', { name: 'Cursor', exact: true });
  const codexTab = pickerDialog.getByRole('tab', { name: 'Codex', exact: true });
  const searchSurface = pickerSearch.locator('..');
  const defaultSearch = await inputSurface(searchSurface);
  assert.equal(defaultSearch.outlineStyle, 'none');
  await pickerSearch.click();
  assert.deepEqual(await inputSurface(searchSurface), defaultSearch);
  await cursorTab.press('Shift+Tab');
  await pickerSearch.and(page.locator(':focus')).waitFor();
  const focusedSearch = await inputSurface(searchSurface);
  assert.deepEqual(focusedSearch, { ...defaultSearch, outlineStyle: 'solid', outlineWidth: '1px' });
  await pickerSearch.press('z');
  await pickerSearch.and(page.locator(':focus')).waitFor();
  await waitForInputOutlineFade(searchSurface);
  assert.deepEqual(await inputSurface(searchSurface), defaultSearch);
  await pickerSearch.press('Backspace');
  await cursorTab.press('Shift+Tab');
  await pickerSearch.and(page.locator(':focus')).waitFor();
  assert.deepEqual(await inputSurface(searchSurface), focusedSearch);
  await pickerSearch.click();
  assert.deepEqual(await inputSurface(searchSurface), defaultSearch);
  await cursorTab.focus();
  assert.deepEqual(await inputSurface(searchSurface), { ...focusedSearch, outlineStyle: 'none', outlineWidth: '0px' });
  assert.equal(await cursorTab.getAttribute('aria-selected'), 'true');
  // The agent's logo, the current-agent dot and its name on hover.
  assert.equal(await cursorTab.locator('svg').count(), 1);
  assert.equal(await cursorTab.locator('span[data-current-agent]').count(), 1);
  await cursorTab.hover();
  await page.getByRole('tooltip', { name: 'Cursor' }).waitFor();
  const switchNotice = pickerDialog.getByText('Switching agent starts a fresh session.');
  assert.equal(await switchNotice.count(), 0);
  await cursorTab.press('ArrowDown');
  assert.equal(await codexTab.getAttribute('aria-selected'), 'true');
  await pickerDialog.getByRole('option', { name: 'Codex default', exact: true }).waitFor();
  assert.equal(await pickerDialog.getByRole('option', { name: 'Standard', exact: true }).count(), 0);
  await switchNotice.waitFor();
  await codexTab.press('ArrowDown');
  await pickerDialog.getByText('Local has no model yet.').waitFor();
  assert.equal(await pickerDialog.getByRole('option').count(), 0);
  const agents = pickerDialog.getByRole('tablist', { name: 'Agents' });
  await pickerSearch.fill('unknown');
  await agents.waitFor({ state: 'hidden' });
  await pickerDialog.getByText('No matches. Try another search.').waitFor();
  await pickerSearch.fill('cursor-fast-v2');
  await pickerDialog.getByRole('option').filter({ hasText: 'Fast' }).waitFor();
  assert.equal(await pickerDialog.getByRole('option').count(), 1);
  await audit('[role="dialog"]');
  await pickerSearch.press('Enter');
  await pickerDialog.waitFor({ state: 'hidden' });
  await picker.getByText('Fast', { exact: true }).waitFor();
  await picker.press('Enter');
  await agents.waitFor();
  // A fixed size keeps the search field and agents in place while browsing.
  const popupSize = () => pickerDialog.evaluate((element) => [(element as HTMLElement).offsetWidth, (element as HTMLElement).offsetHeight]);
  assert.deepEqual(await popupSize(), [400, 300]);
  await codexTab.click();
  assert.deepEqual(await popupSize(), [400, 300]);
  await pickerSearch.press('Escape');
  await pickerDialog.waitFor({ state: 'hidden' });

  await open('controls-tabbed-picker--long-list');
  await page.getByRole('button', { name: 'Model', exact: true }).click();
  await page.getByRole('tab', { name: 'Ollama', exact: true }).click();
  const longPanel = page.getByRole('tabpanel');
  const row = page.getByRole('option', { name: 'Local model 3', exact: true });
  const rowBox = await row.boundingBox();
  assert.ok(rowBox);
  // The wheel over a model row scrolls the list.
  await page.mouse.move(rowBox.x + 40, rowBox.y + rowBox.height / 2);
  await page.mouse.wheel(0, 200);
  await longPanel.evaluate((element) => new Promise<void>((resolve, reject) => {
    const started = Date.now();
    const check = () => element.scrollTop > 0 ? resolve() : Date.now() - started > 2000 ? reject(new Error('The model list did not scroll')) : requestAnimationFrame(check);
    check();
  }));
  await page.keyboard.press('Escape');
  assert.equal(await picker.evaluate((element) => element === document.activeElement), true);
  await picker.press('Enter');
  await pickerSearch.press('Escape');
  await pickerDialog.waitFor({ state: 'hidden' });
  assert.equal(await picker.evaluate((element) => element === document.activeElement), true);

  await open('controls-tabbed-picker--agent-interaction');
  await page.getByRole('button', { name: 'Model', exact: true }).getByText('Codex default', { exact: true }).waitFor();
  await page.getByRole('button', { name: 'Model', exact: true }).and(page.locator(':focus')).waitFor();

  await open('controls-tabbed-picker--model-settings');
  await picker.press('Enter');
  assert.equal(await pickerDialog.getByRole('slider').count(), 0);
  await pickerDialog.getByRole('tab', { name: 'Codex', exact: true }).click();
  await pickerDialog.getByRole('option', { name: 'Codex default', exact: true }).click();
  const effort = pickerDialog.getByRole('slider', { name: 'Effort' });
  assert.equal(await effort.getAttribute('aria-valuetext'), 'Low');
  await effort.press('End');
  assert.equal(await effort.getAttribute('aria-valuetext'), 'Max');
  await effort.press('Home');
  assert.equal(await effort.getAttribute('aria-valuetext'), 'Low');
  await effort.press('ArrowRight');
  await effort.press('ArrowRight');
  assert.equal(await effort.getAttribute('aria-valuetext'), 'High, Recommended');
  assert.equal(await picker.getByText('High', { exact: true }).count(), 0);
  assert.equal(await pickerDialog.evaluate((panel) => getComputedStyle(panel).borderTopWidth), '1px');
  assert.ok(await pickerDialog.evaluate((panel) => parseFloat(getComputedStyle(panel).borderTopLeftRadius) >= 12));
  await audit('[role="dialog"]');
  await pickerDialog.getByRole('button', { name: 'Use model' }).press('Enter');
  await picker.getByText('High', { exact: true }).waitFor();
  await picker.and(page.locator(':focus')).waitFor();
  await picker.press('Enter');
  await effort.and(page.locator('[aria-valuetext="High, Recommended"]')).waitFor();
  await pickerSearch.press('Escape');

  const viewport = page.viewportSize();
  assert.ok(viewport);
  await page.setViewportSize({ width: 320, height: 640 });
  await picker.press('Enter');
  await effort.waitFor();
  const apply = await pickerDialog.getByRole('button', { name: 'Use model' }).boundingBox();
  assert.ok(apply && apply.y >= 0 && apply.y + apply.height <= 640);
  const panelBounds = await pickerDialog.boundingBox();
  assert.ok(panelBounds && panelBounds.x >= 0 && panelBounds.x + panelBounds.width <= 320);
  assert.equal(await pickerDialog.evaluate((element) => element.scrollWidth <= element.clientWidth), true);
  await pickerSearch.press('Escape');
  await page.setViewportSize(viewport);

  await open('controls-action-menu--default');
  await page.getByRole('button', { name: 'Thread actions' }).waitFor();

  await open('controls-tooltip--rail-link');
  const railLink = page.getByRole('link', { name: 'Settings', exact: true });
  const hint = page.getByRole('tooltip', { name: 'Open layout settings' });
  await railLink.hover();
  await hint.waitFor();
  await assertTranslucent(hint);
  await page.mouse.move(400, 200);
  await hint.waitFor({ state: 'hidden' });
  await page.keyboard.press('Tab');
  await hint.waitFor();
  await page.keyboard.press('Escape');
  await hint.waitFor({ state: 'hidden' });
  assert.equal(await railLink.evaluate((element) => element === document.activeElement), true);

  await open('controls-hover-card--project-details');
  const project = page.getByRole('button', { name: 'Documentation', exact: true });
  await project.hover();
  const details = page.getByRole('region', { name: 'Documentation details' });
  await details.getByText('guides', { exact: true }).waitFor();
  await assertTranslucent(details.locator('..'));
  await project.focus();
  await page.keyboard.press('Tab');
  const overview = details.getByRole('link', { name: 'Open project overview' });
  assert.equal(await overview.evaluate((element) => element === document.activeElement), true);
  await audit();
  await page.keyboard.press('Escape');
  await details.waitFor({ state: 'hidden' });

  await open('controls-switch-row--preferences');
  const setting = page.getByRole('switch', { name: 'Show left sidebar' });
  await setting.waitFor();
  assert.equal(await setting.getAttribute('aria-checked'), 'true');
  assert.ok(await setting.getAttribute('aria-describedby'));
  const track = await setting.boundingBox();
  const knob = setting.locator('[data-slot="switch-thumb"]');
  const thumb = await knob.boundingBox();
  const label = await page.getByText('Show left sidebar', { exact: true }).boundingBox();
  assert.ok(track && thumb && label);
  assert.ok(thumb.x > track.x && thumb.x + thumb.width < track.x + track.width);
  assert.ok(label.x + label.width < track.x && label.y < track.y + track.height);
  await setting.press('Space');
  assert.equal(await setting.getAttribute('aria-checked'), 'false');
  await assertFocusFill(setting);
  const off = await knob.boundingBox();
  assert.ok(off && off.x < thumb.x);
  assert.equal(await knob.evaluate((element) => getComputedStyle(element).transitionProperty), 'none');
  await setting.click();
  assert.match(await knob.evaluate((element) => getComputedStyle(element).transitionProperty), /translate/);
  await knob.evaluate(async (element) => {
    await Promise.all(element.getAnimations().map((animation) => animation.finished));
  });
  assert.equal((await knob.boundingBox())?.x, thumb.x);
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await setting.click();
  assert.equal((await knob.boundingBox())?.x, off.x);
  assert.equal(await knob.evaluate((element) => getComputedStyle(element).transitionDuration), '0s');
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await audit();
  await page.emulateMedia({ forcedColors: 'active' });
  assert.equal(await setting.evaluate((element) => getComputedStyle(element).outlineWidth), '2px');
  await page.emulateMedia({ forcedColors: 'none' });

  await open('controls-switch-row--agent-interaction');
  await page.locator('[role="switch"][aria-checked="false"]').waitFor();

  await open('layout-workbench--empty');
  await page.getByRole('heading', { name: 'No tools available' }).waitFor();
  await audit();

  for (const story of ['notice--block', 'notice--strip', 'notice--line', 'loading--area', 'loading--line', 'loading--page']) {
    await open('feedback-' + story);
    await page.getByRole(story.startsWith('notice') ? 'alert' : 'status').first().waitFor();
    await audit();
  }
  await open('controls-icon-button--states');
  await page.locator('#storybook-root button').first().waitFor();
  assert.deepEqual(await page.locator('#storybook-root button').evaluateAll((buttons) =>
    [...new Set(buttons.map((button) => `${button.clientWidth} ${button.clientHeight}`))]), ['28 28']);
  await audit();

  const highDensity = await browser.newPage({ deviceScaleFactor: 2 });
  highDensity.setDefaultTimeout(7000);
  await open('controls-textarea-field--invalid', highDensity);
  const highDensityField = highDensity.getByRole('textbox', { name: 'JSON input' });
  await highDensityField.press('Tab');
  await highDensity.keyboard.press('Shift+Tab');
  await highDensityField.and(highDensity.locator(':focus')).waitFor();
  assert.equal((await inputSurface(highDensityField)).outlineWidth, '1px');
  await highDensity.emulateMedia({ forcedColors: 'active' });
  assert.equal((await inputSurface(highDensityField)).outlineWidth, '2px');
  await highDensity.emulateMedia({ reducedMotion: 'reduce' });
  await highDensityField.press('x');
  assert.equal(await highDensityField.evaluate((element) => getComputedStyle(element).animationName), 'none');
  assert.equal((await inputSurface(highDensityField)).outlineStyle, 'none');
  await highDensity.close();
});
