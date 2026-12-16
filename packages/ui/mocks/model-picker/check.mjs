import { URL } from 'node:url';
import assert from 'node:assert/strict';
import { chromium } from 'playwright-core';

const browser = await chromium.launch({ channel: 'chrome', chromiumSandbox: true });
try {
  const page = await browser.newPage({ viewport: { width: 800, height: 680 } });
  page.setDefaultTimeout(3000);
  const errors = [];
  page.on('pageerror', error => errors.push(error));
  const url = new URL('../../../../docs/mocks/model-picker.html', import.meta.url);
  for (const design of 'ABCDEFGH') {
    await page.setViewportSize({ width: 800, height: 680 });
    await page.goto(url.href + '#' + design);
    await page.reload();
    await page.getByLabel('Model picker', { exact: true }).waitFor();
    await page.screenshot({ path: '/tmp/yokai-' + design + '.png' });
    if (design === 'D') await page.getByRole('button', { name: /Codex/ }).click();
    else if ('ABH'.includes(design)) await page.getByRole('tab', { name: 'Codex' }).click();
    await page.getByRole('option', { name: /Astra.*Codex/ }).click();
    if (design === 'H') {
      assert.equal(await page.getByRole('option').count(), 2);
      const slider = page.getByRole('slider', { name: 'Effort' });
      const selectedColor = () => page.locator('.effort-stops [aria-pressed=true]').evaluate(el => globalThis.getComputedStyle(el).color);
      const applyColor = () => page.getByText('Use model').evaluate(el => globalThis.getComputedStyle(el).backgroundColor);
      const neutral = await applyColor();
      for (const style of ['Ticks', 'Dots', 'Segments', 'Wave', 'Pill', 'Steps']) {
        await page.getByRole('button', { name: style, exact: true }).click();
        await page.locator('.effort-scale').screenshot({ path: '/tmp/yokai-effort-' + style + '.png' });
        const colors = new Set([await selectedColor()]);
        await slider.press('ArrowRight');
        colors.add(await selectedColor());
        assert.equal(await slider.getAttribute('aria-valuetext'), 'Max');
        assert.equal(await selectedColor(), 'rgb(191, 174, 230)');
        const track = await page.locator('.effort-track').boundingBox();
        assert.ok(track);
        await page.mouse.move(track.x + track.width, track.y + track.height / 2);
        await page.mouse.down();
        await page.mouse.move(track.x + track.width / 3, track.y + track.height / 2, { steps: 12 });
        await page.mouse.up();
        assert.equal(await slider.getAttribute('aria-valuetext'), 'Medium');
        colors.add(await selectedColor());
        await slider.press('Home');
        colors.add(await selectedColor());
        assert.equal(colors.size, 4);
        assert.equal(await applyColor(), neutral);
        await page.getByRole('button', { name: 'High', exact: true }).click();
        assert.equal(await slider.getAttribute('aria-valuetext'), 'High');
      }
    }
    if ('BH'.includes(design)) await page.getByRole('slider').press('Home');
    else await page.getByRole('radio', { name: 'Low' }).click();
    await page.getByText('Use model').click();
    const trigger = page.getByRole('button', { name: /Astra.*Low/ });
    await trigger.click();
    await page.getByLabel('Search agents or models').fill('Sonnet');
    assert.equal(await page.getByRole('option').count(), 2);
    await page.getByRole('option', { name: /Sonnet.*Claude Code/ }).click();
    await page.getByRole('radio', { name: '1M' }).waitFor();
    if (design === 'D') await page.getByRole('button', { name: 'Results' }).click();
    await page.getByRole('option', { name: /Sonnet.*Cursor/ }).click();
    if (design === 'H') {
      await page.getByRole('button', { name: 'Clear search' }).click();
      await page.getByRole('tab', { name: 'Cursor', selected: true }).waitFor();
    }
    assert.equal(await page.getByRole('radio', { name: '1M' }).count(), 0);
    await page.getByText('Use model').click();
    const cursor = page.getByRole('button', { name: /Cursor.*Sonnet/ });
    await cursor.click();
    await page.getByLabel('Search agents or models').fill('OpenAI');
    assert.equal(await page.getByRole('option').count(), 2);
    await page.keyboard.press('Escape');
    await page.setViewportSize({ width: 320, height: 640 });
    await cursor.click();
    await page.screenshot({ path: '/tmp/yokai-narrow-' + design + '.png' });
    assert.ok(await page.evaluate(() => globalThis.document.documentElement.scrollWidth <= globalThis.innerWidth));
  }
  assert.deepEqual(errors, []);
} finally {
  await browser.close();
}
