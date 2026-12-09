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
    await page.goto(origin + '/iframe.html?id=' + id + '&viewMode=story');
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
  await audit();

  await open('controls-command-menu--empty');
  const trigger = page.getByRole('button', { name: 'Open commands' });
  await trigger.click();
  const search = page.getByRole('combobox', { name: 'Search commands' });
  await search.waitFor();
  await audit();
  await page.keyboard.press('Escape');
  await search.waitFor({ state: 'hidden' });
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
});
