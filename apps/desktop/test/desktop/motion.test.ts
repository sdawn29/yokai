import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { Page } from 'playwright-core';
import { launchWorkbench, sidePane } from './workbench';

/** Lists every transition that starts, as `class property`, so nothing here depends on catching one midway. */
async function watch(page: Page) {
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await page.evaluate(() => {
    const seen: string[] = [];
    Object.assign(window, { seen });
    document.addEventListener('transitionrun', ({ target, propertyName }) => {
      const element = target as Element;
      seen.push(`${element.getAttribute('class') ?? ''} ${element.closest('button')?.getAttribute('class') ?? ''} ${element.getAttribute('data-slot') ?? ''} | ${propertyName}`);
    }, true);
  });
  return {
    clear: () => page.evaluate(() => { (window as unknown as { seen: string[] }).seen.length = 0; }),
    ran: (part: string, property: string) => page.evaluate(([name, wanted]) => (window as unknown as { seen: string[] }).seen
      .some((entry) => entry.split(' | ')[0]!.includes(name!) && entry.endsWith(`| ${wanted}`)), [part, property]),
  };
}

test('the right sidebar slides for a pointer and changes at once from the keyboard', { timeout: 60_000 }, async (context) => {
  const { page } = await launchWorkbench(context);
  await page.getByRole('heading', { name: 'New thread' }).waitFor();
  const pane = sidePane(page);
  const open = page.getByRole('button', { name: 'Expand right sidebar' });
  const close = pane.getByRole('button', { name: 'Collapse right sidebar' });
  const motion = await watch(page);
  if (await open.count()) await open.press('Enter');
  await close.waitFor();
  assert.equal(await motion.ran('utility-pane', 'translate'), false);

  await motion.clear();
  await close.click();
  await pane.waitFor({ state: 'hidden' });
  assert.equal(await motion.ran('utility-pane', 'translate'), true);
  // Its content goes once it has left.
  await page.waitForFunction(() => !document.getElementById('home-utility')?.childElementCount);

  await motion.clear();
  await open.click();
  await close.waitFor();
  assert.equal(await motion.ran('utility-pane', 'translate'), true);

  await motion.clear();
  await close.press('Enter');
  await pane.waitFor({ state: 'hidden' });
  assert.equal(await motion.ran('utility-pane', 'translate'), false);

  // Pressed again on its way out, it comes back whole.
  await open.click();
  await close.click();
  await open.click();
  await close.waitFor();
  await page.waitForFunction(() => {
    const element = document.getElementById('home-utility')!;
    return !element.getAnimations().length && getComputedStyle(element).opacity === '1' && element.childElementCount > 0;
  });

  await page.emulateMedia({ reducedMotion: 'reduce' });
  await motion.clear();
  await close.click();
  await pane.waitFor({ state: 'hidden' });
  assert.equal(await motion.ran('utility-pane', 'translate'), false);
});

test('projects fold, statuses arrive, and Summary and Send change with motion', { timeout: 60_000 }, async (context) => {
  const { page } = await launchWorkbench(context);
  const motion = await watch(page);
  const composer = page.getByRole('region', { name: 'Message composer' });
  await page.getByRole('button', { name: 'New thread', exact: true }).click();
  await composer.getByRole('textbox', { name: 'Message' }).fill('First');
  await composer.getByRole('button', { name: 'Send message', exact: true }).click();
  await page.getByRole('status').filter({ hasText: 'Response complete.' }).waitFor();

  await page.getByRole('combobox', { name: 'Scenario' }).click();
  await page.getByRole('option', { name: 'Request approval', exact: true }).click();
  await motion.clear();
  await composer.getByRole('textbox', { name: 'Message' }).fill('Ask me');
  await composer.getByRole('button', { name: 'Send message', exact: true }).click();
  await page.getByRole('region', { name: 'Approval required' }).waitFor();
  const mark = page.locator('#workbench-sidebar [data-status="needs"]');
  await mark.waitFor();
  assert.equal(await motion.ran('composer-stop', 'scale'), true);
  assert.equal(await motion.ran('ui-feedback', 'scale'), true);

  // The row below travels with the fold, and no copy of a row is left to fade over it.
  await motion.clear();
  const group = page.locator('#workbench-sidebar').getByRole('button', { name: 'No project' });
  await group.click();
  await mark.first().waitFor();
  assert.equal(await motion.ran('accordion-panel', 'height'), true);
  assert.equal(await page.locator('.thread-exit').count(), 0);
  await group.click();
  await page.locator('#workbench-sidebar [data-thread]').first().waitFor();

  const card = page.locator('#thread-summary');
  const toggle = page.locator('#thread-summary-toggle');
  if (await card.count()) await toggle.click();
  await card.waitFor({ state: 'detached' });
  await toggle.click();
  await card.waitFor();
  await motion.clear();
  await toggle.click();
  await card.waitFor({ state: 'detached' });
  assert.equal(await motion.ran('summary-card', 'opacity'), true);
  await toggle.click();
  await card.waitFor();
  await motion.clear();
  await toggle.press('Enter');
  await card.waitFor({ state: 'detached' });
  assert.equal(await motion.ran('summary-card', 'opacity'), false);
});

test('a segmented choice slides its highlight for a pointer only', { timeout: 60_000 }, async (context) => {
  const { page } = await launchWorkbench(context);
  const motion = await watch(page);
  await page.getByRole('link', { name: 'Settings' }).click();
  await page.getByRole('link', { name: 'Conversation' }).or(page.getByRole('button', { name: 'Conversation' })).first().click();
  // Not Mode, which holds every transition while the theme changes.
  const group = page.getByRole('radiogroup', { name: 'Diff layout' });
  await group.waitFor();
  const covers = () => group.evaluate((element) => {
    const chosen = element.querySelector('[aria-checked="true"]')!.getBoundingClientRect();
    const fill = element.querySelector('.segment-selection')!.getBoundingClientRect();
    return Math.abs(chosen.left - fill.left) < 1 && Math.abs(chosen.width - fill.width) < 1 && Math.abs(chosen.top - fill.top) < 1 && Math.abs(chosen.height - fill.height) < 1;
  });
  assert.equal(await covers(), true);
  await motion.clear();
  const last = group.getByRole('radio').last();
  await last.click();
  await last.and(page.locator('[aria-checked="true"]')).waitFor();
  await group.locator('.segment-selection').evaluate((element) => Promise.allSettled(element.getAnimations().map(({ finished }) => finished)));
  assert.equal(await motion.ran('segment-selection', 'translate'), true);
  assert.equal(await covers(), true);
  await motion.clear();
  await page.keyboard.press('ArrowLeft');
  await group.locator('[aria-checked="true"]:focus').waitFor();
  await last.and(page.locator('[aria-checked="false"]')).waitFor();
  assert.equal(await motion.ran('segment-selection', 'translate'), false);
  assert.equal(await covers(), true);
});
