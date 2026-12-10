import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import path from 'node:path';
import { test } from 'node:test';
import { chromium } from 'playwright-core';
import axe from 'axe-core';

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

  async function open(id: string) {
    // Run axe explicitly after each interaction so Storybook cannot start a competing audit.
    await page.goto(origin + '/iframe.html?id=' + id + '&viewMode=story&globals=a11y.manual:!true');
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

  await open('controls-textarea-field--invalid');
  const field = page.getByRole('textbox', { name: 'JSON input' });
  await field.waitFor();
  assert.ok(await field.getAttribute('aria-describedby'));
  await audit();

  await open('layout-panel-tabs--utility-tabs');
  const firstTab = page.getByRole('tab', { name: 'Browser' });
  const secondTab = page.getByRole('tab', { name: 'Files' });
  await firstTab.waitFor();
  await firstTab.focus();
  await page.keyboard.press('ArrowRight');
  await page.getByText('README.md').waitFor();
  assert.equal(await secondTab.getAttribute('aria-selected'), 'true');
  assert.equal(await secondTab.evaluate((element) => getComputedStyle(element).borderBottomWidth), '0px');
  await audit();

  await open('controls-command-menu--empty');
  const trigger = page.getByRole('button', { name: 'Open commands' });
  await trigger.click();
  const search = page.getByRole('combobox', { name: 'Search commands' });
  await search.waitFor();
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
  assert.equal(await command.evaluate((element) => getComputedStyle(element).outlineStyle), 'none');
  await search.press('ArrowDown');
  assert.equal(await command.evaluate((element) => getComputedStyle(element).outlineStyle), 'solid');
  await audit('[role="dialog"]');
  await search.press('Enter');
  await page.getByRole('status').getByText('Selected example.hello.greet').waitFor();
  assert.equal(await trigger.evaluate((element) => element === document.activeElement), true);

  await open('controls-modal--form');
  const openModal = page.getByRole('button', { name: 'New project' });
  await openModal.click();
  const modal = page.getByRole('dialog', { name: 'New project' });
  const name = modal.getByRole('textbox', { name: 'Project name' });
  await name.waitFor();
  assert.equal(await name.evaluate((element) => element === document.activeElement), true);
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
  assert.equal(await research.evaluate((element) => getComputedStyle(element).outlineStyle), 'none');
  await audit('[role="listbox"]');
  await page.keyboard.press('Escape');
  await scope.press('Enter');
  await page.keyboard.press('ArrowDown');
  await research.and(page.locator('[data-highlighted]')).waitFor();
  assert.equal(await research.evaluate((element) => getComputedStyle(element).outlineStyle), 'solid');
  await page.keyboard.press('Enter');
  await scope.getByText('Research workspace').waitFor();

  await open('controls-tabbed-picker--models');
  const picker = page.getByRole('button', { name: 'Model', exact: true });
  const pickerDialog = page.getByRole('dialog', { name: 'Model', exact: true });
  const pickerSearch = pickerDialog.getByRole('combobox', { name: 'Search agents or models' });
  await picker.press('Enter');
  await pickerSearch.waitFor();
  assert.equal(await pickerSearch.evaluate((element) => element === document.activeElement), true);
  const cursorTab = pickerDialog.getByRole('tab', { name: 'Cursor', exact: true });
  const codexTab = pickerDialog.getByRole('tab', { name: 'Codex', exact: true });
  assert.equal(await cursorTab.getAttribute('aria-selected'), 'true');
  assert.equal(await cursorTab.locator('svg').count(), 1);
  await cursorTab.press('ArrowRight');
  assert.equal(await codexTab.getAttribute('aria-selected'), 'true');
  await pickerDialog.getByRole('option', { name: 'Codex default', exact: true }).waitFor();
  assert.equal(await pickerDialog.getByRole('option', { name: 'Standard', exact: true }).count(), 0);
  await pickerSearch.fill('unknown');
  await pickerDialog.getByText('No matches. Try another search.').waitFor();
  await pickerSearch.fill('cursor-fast-v2');
  await pickerDialog.getByRole('option').filter({ hasText: 'Fast' }).waitFor();
  assert.equal(await pickerDialog.getByRole('option').count(), 1);
  await audit('[role="dialog"]');
  await pickerSearch.press('Enter');
  await pickerDialog.waitFor({ state: 'hidden' });
  await picker.getByText('Fast', { exact: true }).waitFor();
  assert.equal(await picker.evaluate((element) => element === document.activeElement), true);
  await picker.press('Enter');
  await pickerSearch.press('Escape');
  await pickerDialog.waitFor({ state: 'hidden' });
  assert.equal(await picker.evaluate((element) => element === document.activeElement), true);

  await open('controls-tabbed-picker--agent-interaction');
  await page.getByRole('tab', { name: 'Codex', exact: true }).and(page.locator('[aria-selected="true"]')).waitFor();

  await open('controls-tooltip--rail-link');
  const railLink = page.getByRole('link', { name: 'Settings', exact: true });
  const hint = page.getByRole('tooltip', { name: 'Open layout settings' });
  await railLink.hover();
  await hint.waitFor();
  assert.equal(await hint.evaluate((element) => getComputedStyle(element).backgroundColor), 'rgb(27, 27, 27)');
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
  const thumb = await setting.locator('[data-slot="switch-thumb"]').boundingBox();
  const label = await page.getByText('Show left sidebar', { exact: true }).boundingBox();
  assert.ok(track && thumb && label);
  assert.ok(thumb.x > track.x && thumb.x + thumb.width < track.x + track.width);
  assert.ok(label.x + label.width < track.x && label.y < track.y + track.height);
  await setting.press('Space');
  assert.equal(await setting.getAttribute('aria-checked'), 'false');
  assert.equal(await setting.evaluate((element) => getComputedStyle(element).outlineWidth), '2px');
  await audit();

  await open('controls-switch-row--agent-interaction');
  await page.locator('[role="switch"][aria-checked="false"]').waitFor();

  await open('layout-workbench--empty');
  await page.getByRole('heading', { name: 'No tools available' }).waitFor();
  await audit();
});
