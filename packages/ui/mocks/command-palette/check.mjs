import assert from 'node:assert/strict';
import { URL } from 'node:url';
import { chromium } from 'playwright-core';

const browser = await chromium.launch({ channel: 'chrome' });
try {
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  page.setDefaultTimeout(2500);
  await page.goto(new URL('../../../../docs/mocks/command-palette.html', import.meta.url).href);
  const field = page.getByRole('combobox');
  const active = page.locator('[data-highlighted]');
  const press = key => page.keyboard.press(key);
  await field.waitFor();
  await page.waitForTimeout(300);
  await page.screenshot({ path: '/tmp/yokai-palette.png' });
  assert.match(await active.innerText(), /release workflow/);
  await press('ArrowDown');
  assert.match(await active.innerText(), /model picker/);
  await press('Control+p');
  assert.equal(await page.getByText('Polish the model picker', {exact:true}).and(page.locator('[role=dialog] span')).count(), 0);
  await page.getByRole('button', {name:'Projects', exact:true}).click();
  await field.fill('provider');
  await page.getByText('Search all', {exact:true}).click();
  assert.match(await active.innerText(), /searching providers/);
  await press('Enter');
  await page.getByRole('heading', { name: 'Polish the model picker' }).waitFor();
  await press('Control+k');
  await field.waitFor();
  await page.getByText('Actions', {exact:true}).click();
  await field.fill('terminal');
  assert.match(await active.innerText(), /Open Terminal/);
  await press('Escape');
  await field.waitFor({ state: 'hidden' });
  await page.reload();
  await page.setViewportSize({ width: 360, height: 650 });
  await field.waitFor();
  await page.waitForTimeout(250);
  await page.screenshot({path:'/tmp/yokai-small.png'});
  const dialog = page.getByRole('dialog');
  const bounds = await dialog.boundingBox();
  assert.ok(bounds.x >= 0 && bounds.x + bounds.width <= 360 && bounds.y + bounds.height <= 650);
  await page.getByText('Files', {exact:true}).click();
  await field.fill('theme');
  assert.match(await active.innerText(), /theme.css/);
} finally {
  await browser.close();
}
