import { addEcho } from './workbench';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { readFile, writeFile } from 'node:fs/promises';
import { once } from 'node:events';
import { setTimeout as delay } from 'node:timers/promises';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import path from 'node:path';
import { offeredNativeAgents } from '@yokai/workbench-contract';
import { test } from 'node:test';
import type { Locator, Page } from 'playwright-core';
import { launchWorkbench, waitForImage, sidePane, openThread, filesProfile, openSearch } from './workbench';

async function checkViewerOverlay(dialog: Locator) {
  assert.ok(await dialog.evaluate((el) => {
    const rect = el.getBoundingClientRect();
    return Math.abs(rect.width - innerWidth * 0.84) < 1 && Math.abs(rect.height - innerHeight * 0.84) < 1 &&
      Math.abs(rect.left - innerWidth * 0.08) < 1 && Math.abs(rect.top - innerHeight * 0.08) < 1 &&
      getComputedStyle(el).backgroundColor === 'rgba(0, 0, 0, 0)';
  }));
  assert.ok(await dialog.locator('header').evaluate((header) => {
    const style = getComputedStyle(header);
    return style.backdropFilter.includes('blur') && style.backgroundColor.includes('0.75');
  }));
}

/** Waits until the current find match is inside the conversation's view, in the line that reads `line`. */
async function foundInView(page: Page, line: string) {
  await page.waitForFunction((wanted) => {
    const highlights = CSS.highlights as unknown as Map<string, Set<Range>>;
    const [range] = highlights.get('yokai-find-current') ?? [];
    if (!(range instanceof Range) || range.startContainer.parentElement?.closest('p')?.textContent !== wanted) return false;
    const view = document.querySelector('[role="log"]')!.getBoundingClientRect();
    const match = range.getBoundingClientRect();
    return match.top >= view.top && match.bottom <= view.bottom;
  }, line);
}

/** Waits for a log to reach its end, which it glides to. */
const reachedEnd = (log: Locator) => log.evaluate((element) => new Promise<void>((resolve) => {
  const check = () => element.scrollHeight - element.clientHeight - element.scrollTop <= 1
    ? resolve() : void requestAnimationFrame(check);
  check();
}));

test('an MCP app is told its call, and reaches neither Yokai nor a domain its server did not declare', { timeout: 60_000 }, async (context) => {
  const [projectId, sessionId, secondId] = [randomUUID(), randomUUID(), randomUUID()];
  const html = `<p id="said">waiting</p><p id="held">waiting</p><script>
const send = (message) => parent.postMessage({ jsonrpc: '2.0', ...message }, '*');
const got = {};
addEventListener('message', ({ data }) => {
  if (data.id === 1) send({ method: 'ui/notifications/initialized' });
  if (data.method === 'ui/notifications/tool-input') got.input = data.params.arguments.place;
  if (data.method === 'ui/notifications/tool-result') document.getElementById('said').textContent = got.input + ', ' + data.params.content[0].text;
});
send({ id: 1, method: 'ui/initialize', params: { protocolVersion: '2026-01-26', appCapabilities: {} } });
let reach = 'app reached';
try { parent.document.title; } catch { reach = 'app hidden'; }
// The request is refused by the app's own policy, before anything outside the frame sees it.
addEventListener('securitypolicyviolation', (event) => {
  document.getElementById('held').textContent = [event.effectiveDirective, reach, window.workbench ? 'bridge' : 'no bridge'].join(', ');
});
fetch('https://undeclared.example.org/').catch(() => {});
</script>`;
  const { page } = await launchWorkbench(context, false, false, { prepareProfile: async (profile) => {
    await filesProfile(projectId, sessionId, secondId)(profile);
    const file = path.join(profile, 'workbench', 'threads.json');
    const saved = JSON.parse(await readFile(file, 'utf8')) as { sessions: { turns: unknown[] }[] };
    saved.sessions[0]!.turns = [{ id: randomUUID(), prompt: 'Show the place', response: 'Here it is.', status: 'completed',
      visuals: [{ id: randomUUID(), title: 'places / show', html, app: { server: '0123456789abcdef', csp: {},
        input: JSON.stringify({ place: 'Harbour' }), result: JSON.stringify({ content: [{ type: 'text', text: 'found' }] }) } }] }];
    await writeFile(file, JSON.stringify(saved));
  } });
  await openThread(page, 'Files conversation', 'Show the place');
  const drawn = page.getByRole('figure', { name: 'places / show' }).frameLocator('iframe');
  await drawn.getByText('Harbour, found').waitFor();
  await drawn.getByText('connect-src, app hidden, no bridge').waitFor();
});

test('a page from an agent runs its scripts but reaches neither the app nor the network', { timeout: 60_000 }, async (context) => {
  const [projectId, sessionId, secondId] = [randomUUID(), randomUUID(), randomUUID()];
  let requests = 0;
  const server = createServer((_, response) => { requests++; response.end(); });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  context.after(() => server.close());
  const address = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  const html = `<div style="height:300px;color:var(--foreground)"><p id="ran">still</p><p id="net">waiting</p></div>
<label><input type="checkbox"> Keep</label><button onclick="yokai.ask('Use option B')">Pick B</button>
<a href="${address}/link">A link</a><img src="${address}/image"><script>
setTimeout(() => { throw new Error('boom'); }, 100);
document.getElementById('ran').textContent = 'script ran';
let reach = 'app reached';
try { parent.document.title; } catch { reach = 'app hidden'; }
fetch('${address}/fetch').then(() => 'network reached', () => 'network refused').then((net) => {
  document.getElementById('net').textContent = net + ', ' + reach + ', ' + (window.workbench ? 'bridge' : 'no bridge');
});

</script>`;
  // Wider than the thread, so it is scaled down, and it grows when used.
  const wide = `<div style="width:1400px;height:100px"><button onclick="this.parentElement.style.height='400px'">Grow</button>
<input aria-label="Name"><table><tr><td>cell</td></tr></table></div>`;
  const { application, page } = await launchWorkbench(context, false, false, { prepareProfile: async (profile) => {
    await filesProfile(projectId, sessionId, secondId)(profile);
    const file = path.join(profile, 'workbench', 'threads.json');
    const saved = JSON.parse(await readFile(file, 'utf8')) as { sessions: { turns: unknown[] }[] };
    saved.sessions[0]!.turns = [{ id: randomUUID(), prompt: 'Draw the saved draft', response: 'Here it is.', status: 'completed',
      visuals: [{ id: randomUUID(), title: 'Draft map', html }, { id: randomUUID(), title: 'Long page', html: '<div style="height:1200px">tall</div>' },
        { id: randomUUID(), title: 'Wide page', html: wide }] }];
    await writeFile(file, JSON.stringify(saved));
  } });
  await openThread(page, 'Files conversation', 'saved draft');
  const figure = page.getByRole('figure', { name: 'Draft map' });
  const drawn = figure.frameLocator('iframe');
  await drawn.getByText('script ran').waitFor();
  await drawn.getByText('network refused, app hidden, no bridge').waitFor();
  await page.waitForFunction(() => document.querySelector('figure iframe')!.getBoundingClientRect().height >= 300);
  await figure.getByRole('button', { name: 'Copy source' }).click();
  const clipboard = () => application.evaluate(({ clipboard }) => clipboard.readText());
  for (let attempt = 0; attempt < 50 && await clipboard() !== html; attempt++) await page.waitForTimeout(50);
  assert.equal(await clipboard(), html);
  // A page taller than the cap is cut off, and its button shows the whole page.
  const tall = page.getByRole('figure', { name: 'Long page' });
  await tall.getByRole('button', { name: 'Show full page' }).waitFor();
  assert.ok(await tall.locator('iframe').evaluate((frame) => frame.parentElement!.getBoundingClientRect().height <= 480));
  // It opens in place, and closes again.
  await tall.getByRole('button', { name: 'Show full page' }).click();
  assert.ok(await tall.locator('iframe').evaluate((frame) => frame.parentElement!.getBoundingClientRect().height >= 1200));
  await tall.getByRole('button', { name: 'Show less' }).click();
  assert.ok(await tall.locator('iframe').evaluate((frame) => frame.parentElement!.getBoundingClientRect().height <= 480));
  await tall.getByRole('button', { name: 'Expand page' }).click();
  await page.getByRole('dialog', { name: 'Long page' }).waitFor();
  await page.keyboard.press('Escape');
  await page.getByRole('dialog', { name: 'Long page' }).waitFor({ state: 'hidden' });
  // A link asks first, rather than blanking the page, and nothing is requested until it is confirmed.
  // Scrolled into place first: a frame can miss a click sent in the instant it moves.
  await figure.locator('iframe').evaluate((frame) => frame.scrollIntoView({ block: 'end' }));
  await delay(200);
  await drawn.getByText('A link').click();
  const ask = figure.getByRole('group', { name: 'Open link' });
  await ask.getByText(`${address}/link`).waitFor();
  await ask.getByRole('button', { name: 'Cancel' }).click();
  await ask.waitFor({ state: 'hidden' });
  await delay(500);
  await drawn.getByText('script ran').waitFor();
  assert.equal(requests, 0);
  // A new theme reaches the page in place: its state stays.
  const keep = drawn.getByRole('checkbox', { name: 'Keep' });
  await keep.check();
  const ink = () => drawn.locator('html').evaluate(() => getComputedStyle(document.documentElement).getPropertyValue('--foreground'));
  const before = await ink();
  await page.evaluate(() => { document.documentElement.style.setProperty('--color-ink', '#161616'); });
  for (let tries = 0; tries < 30 && (await ink()) === before; tries++) await delay(100);
  assert.notEqual(await ink(), before);
  assert.ok(await keep.isChecked());
  // And behind the code.
  await figure.getByRole('radio', { name: 'Code' }).click();
  await figure.getByLabel('Page source').getByText('script ran', { exact: false }).waitFor();
  await figure.getByRole('radio', { name: 'Preview' }).click();
  assert.ok(await keep.isChecked());
  // A page can put text in the message box, and nothing is sent.
  await drawn.getByRole('button', { name: 'Pick B' }).click();
  await page.getByRole('textbox', { name: 'Message' }).getByText('Use option B').waitFor();
  // A script that stops is reported, and Reload draws the page again.
  await figure.getByRole('alert').getByText('boom', { exact: false }).waitFor();
  await figure.getByRole('button', { name: 'Reload page' }).click();
  await drawn.getByText('script ran').waitFor();
  await drawn.locator('body').evaluate((_, url) => { location.href = url; }, `${address}/navigate`);
  await delay(500);
  assert.equal(requests, 0);
  // Form controls come styled, and a scaled page still follows its own height.
  const scaled = page.getByRole('figure', { name: 'Wide page' });
  const field = scaled.frameLocator('iframe').getByRole('textbox', { name: 'Name' });
  assert.equal(await field.evaluate((element) => getComputedStyle(element).borderTopWidth + ' ' + getComputedStyle(element).minHeight), '0px 32px');
  const height = () => scaled.locator('iframe').evaluate((frame) => frame.getBoundingClientRect().height);
  await scaled.locator('iframe').evaluate((frame) => frame.scrollIntoView({ block: 'center' }));
  await delay(200);
  const short = await height();
  // Playwright does not allow for a frame's scale, so the button's place on screen is worked out here.
  const grow = await scaled.frameLocator('iframe').getByRole('button', { name: 'Grow' }).evaluate((button) => {
    const { x, y, width, height } = button.getBoundingClientRect();
    return { x: x + width / 2, y: y + height / 2 };
  });
  const placed = await scaled.locator('iframe').evaluate((frame) => {
    const { x, y, width } = frame.getBoundingClientRect();
    return { x, y, scale: width / (frame as HTMLIFrameElement).offsetWidth };
  });
  await page.mouse.click(placed.x + grow.x * placed.scale, placed.y + grow.y * placed.scale);
  for (let tries = 0; tries < 30 && (await height()) < short * 2; tries++) await delay(100);
  assert.ok(await height() >= short * 2);
  // How tall each page came out is kept, to hold its place when it loads again.
  await delay(700);
  assert.match(await page.evaluate(() => localStorage.getItem('yokai.sizes') ?? ''), /"page:/);
});

test('a reply renders math, diagrams, callouts, pictures, file links and runnable commands', {
  timeout: 60_000, skip: process.platform === 'win32',
}, async (context) => {
  const [projectId, sessionId, secondId] = [randomUUID(), randomUUID(), randomUUID()];
  const response = [
    'Energy is $E = mc^2$ and it costs $5 or $10.', '$$\\sum_{i=1}^n i$$', '> [!WARNING]\n> Mind the gap.',
    '<details><summary>More</summary>\n\nHidden words.\n\n</details>', '<img src="x" onerror="window.pwned=1"><script>window.pwned=2</script>',
    '```mermaid\ngraph TD\n  Start --> Finish\n```', '![a dot](dot.png)', '![far](https://example.com/far.png)',
    'Read [the draft](src/nested/draft.txt:3).', '- [x] shipped', '| a | b |\n|---|---|\n| 1 | 2 |',
    `| Name | Where | ${'Responsibility | '.repeat(5)}\n|${'---|'.repeat(7)}\n| Internationalization | [src/nested/draft.txt](src/nested/draft.txt) | ${'Unquestionably straightforward configuration | '.repeat(5)}`,
    `| Link | Short | Note |\n|---|---|---|\n| https://example.com/${'releases'.repeat(40)} | https://example.com/a | Kept in view |`, 'Noted[^1].\n\n[^1]: A footnote.', '```bash\necho ran-$((40+2))\n```',
  ].join('\n\n');
  const { page } = await launchWorkbench(context, false, false, { terminal: true, prepareProfile: async (profile) => {
    await filesProfile(projectId, sessionId, secondId)(profile);
    await writeFile(path.join(profile, 'source', 'dot.png'), Buffer.from(
      'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhWpJ8QAAAABJRU5ErkJggg==', 'base64'));
    const file = path.join(profile, 'workbench', 'threads.json');
    const saved = JSON.parse(await readFile(file, 'utf8')) as { sessions: { turns: { response: string }[] }[] };
    saved.sessions[0]!.turns[0]!.response = response;
    await writeFile(file, JSON.stringify(saved));
  } });
  await openThread(page, 'Files conversation', 'saved draft');
  const reply = page.locator('.markdown-reply');
  await reply.locator('svg[role="img"]').first().waitFor();
  assert.equal(await reply.locator('svg[role="img"]').count(), 2);
  assert.equal(await reply.locator('li.task-list-item').getByRole('img', { name: 'Done' }).count(), 1);
  assert.equal(await reply.locator('table').first().locator('td').count(), 2);
  // A wide table scrolls sideways and splits no word over two lines.
  const wide = await reply.locator('.reply-table').nth(1).evaluate((table) => {
    const split: string[] = [];
    const walker = document.createTreeWalker(table, NodeFilter.SHOW_TEXT);
    for (let node = walker.nextNode(); node; node = walker.nextNode()) {
      for (const { 0: word, index } of node.textContent!.matchAll(/[\p{L}.]+/gu)) {
        const range = document.createRange();
        range.setStart(node, index);
        range.setEnd(node, index + word.length);
        if (new Set([...range.getClientRects()].map(({ top }) => Math.round(top))).size > 1) split.push(word);
      }
    }
    return { split, scrolls: table.scrollWidth > table.clientWidth };
  });
  assert.deepEqual(wide, { split: [], scrolls: true });
  // A link shown as its address wraps there, at a width that can be read, and leaves the other columns in view.
  const addressed = reply.locator('.reply-table').nth(2);
  assert.equal(await addressed.evaluate((table) => table.scrollWidth > table.clientWidth), false);
  const [long, short] = await addressed.locator('a').evaluateAll((links) => links.map((link) => link.getBoundingClientRect().toJSON() as DOMRect));
  assert.equal(Math.round(long!.width), 320);
  assert.ok(long!.height > short!.height * 2, 'the long one takes several lines');
  assert.ok(short!.height < 30, 'the short one takes one');
  await reply.getByText('A footnote.').waitFor();
  assert.equal(await reply.locator('.hljs').count(), 1);
  await reply.getByText('it costs $5 or $10.', { exact: false }).waitFor();
  assert.equal(await reply.getByRole('note').filter({ hasText: 'Warning' }).count(), 1);
  await reply.getByText('More').click();
  await reply.getByText('Hidden words.').waitFor();
  assert.equal(await page.evaluate(() => (window as unknown as { pwned?: number }).pwned), undefined);
  assert.equal(await reply.locator('script, [onerror]').count(), 0);
  assert.equal(await reply.getByText('window.pwned').count(), 0);

  const diagram = reply.getByRole('region', { name: 'Diagram' }).locator('img');
  await diagram.waitFor({ timeout: 20_000 });
  await waitForImage(diagram);
  // A small diagram keeps its own size.
  assert.ok((await diagram.boundingBox())!.width < 300);
  const original = (await diagram.boundingBox())!.width;
  const frame = reply.getByRole('region', { name: 'Diagram' });
  await reply.getByRole('button', { name: 'Zoom in', exact: true }).click();
  await reply.getByRole('button', { name: 'Reset zoom, currently 125%' }).waitFor();
  assert.ok((await diagram.boundingBox())!.width > original);
  await frame.press('+');
  await frame.press('+');
  await reply.getByRole('button', { name: 'Reset zoom, currently 200%' }).waitFor();
  assert.ok(Math.abs((await diagram.boundingBox())!.width - original * 2) < 2);
  const reset = reply.getByRole('button', { name: 'Reset zoom, currently 200%' });
  assert.ok(await reset.evaluate((button) => button.scrollHeight <= button.clientHeight));
  await frame.evaluate((element) => element.scrollIntoView({ block: 'center' }));
  if (process.env.YOKAI_SCREENSHOTS) await page.screenshot({
    path: path.join(process.env.YOKAI_SCREENSHOTS, 'mermaid-zoom.png'), animations: 'disabled', scale: 'css',
  });
  await reply.getByRole('radio', { name: 'Code', exact: true }).click();
  await reply.getByLabel('Diagram source').waitFor();
  await reply.getByRole('radio', { name: 'Preview', exact: true }).click();
  await waitForImage(diagram);
  await reset.waitFor();
  for (let i = 0; i < 6; i++) await frame.press('=');
  assert.ok(await reply.getByRole('button', { name: 'Zoom in', exact: true }).isDisabled());
  assert.ok(await frame.evaluate((box) => box.scrollWidth > box.clientWidth && box.scrollHeight > box.clientHeight));
  await frame.evaluate((element) => element.scrollIntoView({ block: 'center' }));
  const bounds = (await frame.boundingBox())!;
  const x = Math.round(bounds.x + bounds.width / 2);
  const y = Math.round(bounds.y + bounds.height / 2);
  const offset = () => frame.evaluate((box) => [box.scrollLeft, box.scrollTop] as const);
  const [left, top] = await offset();
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x - 60, y - 45, { steps: 5 });
  await page.mouse.up();
  assert.deepEqual(await offset(), [left + 60, top + 45]);
  await page.mouse.move(x, y);
  assert.deepEqual(await offset(), [left + 60, top + 45]);
  await page.mouse.wheel(0, 40);
  await page.waitForFunction((previous) => document.querySelector('[aria-label="Diagram"]')!.scrollTop > previous, top + 45);
  await reply.getByRole('button', { name: 'Reset zoom, currently 800%' }).waitFor();
  const client = await page.context().newCDPSession(page);
  await client.send('Input.synthesizePinchGesture', { x, y, scaleFactor: 0.75, gestureSourceType: 'mouse' });
  await page.waitForFunction(() => {
    const img = document.querySelector<HTMLImageElement>('[aria-label="Diagram"] img')!;
    return img.width < img.naturalWidth * 7;
  });
  await frame.press('0');
  await frame.evaluate((element) => element.scrollIntoView({ block: 'center' }));
  const normal = (await frame.boundingBox())!;
  const touchPoints = (gap: number) => [-1, 1].map((side, id) => ({ x: x + gap * side, y: normal.y + 70, id }));
  await client.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: touchPoints(30) });
  await client.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: touchPoints(60) });
  await client.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  await reset.waitFor();
  const expand = reply.getByRole('button', { name: 'Expand diagram' });
  await expand.click();
  const modal = page.getByRole('dialog', { name: 'Mermaid diagram' });
  const full = modal.getByRole('region', { name: 'Diagram' });
  await full.waitFor();
  await waitForImage(full.locator('img'));
  await checkViewerOverlay(modal);
  assert.ok(await full.evaluate((box) => box.scrollWidth === box.clientWidth && box.scrollHeight === box.clientHeight));
  await page.waitForFunction(() => document.activeElement?.hasAttribute('data-expanded-picture'));
  if (process.env.YOKAI_SCREENSHOTS) await page.screenshot({
    path: path.join(process.env.YOKAI_SCREENSHOTS, 'mermaid-overlay.png'), animations: 'disabled', scale: 'css',
  });
  const overlayWidth = async () => (await full.locator('img').boundingBox())!.width;
  const fitted = await overlayWidth();
  const zoomIn = modal.getByRole('button', { name: 'Zoom in', exact: true });
  const zoomOut = modal.getByRole('button', { name: 'Zoom out', exact: true });
  await zoomIn.click();
  assert.ok(Math.abs(await overlayWidth() - fitted * 1.25) < 1);
  await zoomIn.click();
  assert.ok(Math.abs(await overlayWidth() - fitted * 1.5) < 1);
  if (process.env.YOKAI_SCREENSHOTS) await page.screenshot({
    path: path.join(process.env.YOKAI_SCREENSHOTS, 'mermaid-overlay-150.png'), animations: 'disabled', scale: 'css',
  });
  await zoomOut.click();
  assert.ok(Math.abs(await overlayWidth() - fitted * 1.25) < 1);
  await modal.getByRole('button', { name: 'Reset zoom, currently 125%' }).click();
  assert.equal(await overlayWidth(), fitted);
  const area = (await full.boundingBox())!;
  const center = { x: Math.round(area.x + area.width / 2), y: Math.round(area.y + area.height / 2) };
  await client.send('Input.synthesizePinchGesture', { ...center, scaleFactor: 2.5, gestureSourceType: 'mouse' });
  await client.detach();
  await page.waitForFunction(() => {
    const box = document.querySelector('[data-expanded-picture]')!;
    return box.scrollWidth > box.clientWidth && box.scrollHeight > box.clientHeight;
  });
  const position = await full.evaluate((box) => [box.scrollLeft, box.scrollTop] as const);
  await page.mouse.move(center.x, center.y);
  await page.mouse.down();
  await page.mouse.move(center.x - 40, center.y - 30, { steps: 4 });
  await page.mouse.up();
  assert.deepEqual(await full.evaluate((box) => [box.scrollLeft, box.scrollTop]), [position[0] + 40, position[1] + 30]);
  const pinched = await overlayWidth();
  await zoomOut.click();
  assert.ok(await overlayWidth() < pinched);
  await modal.getByRole('button', { name: 'Reset zoom' }).click();
  assert.equal(await overlayWidth(), fitted);
  await page.keyboard.press('Escape');
  await modal.waitFor({ state: 'hidden' });
  assert.ok(await expand.evaluate((button) => button === document.activeElement));
  await expand.click();
  await modal.getByRole('button', { name: 'Reset zoom, currently 100%' }).waitFor();
  await zoomOut.click();
  assert.ok(Math.abs(await overlayWidth() - fitted * 0.75) < 1);
  await modal.getByRole('button', { name: 'Close expanded diagram' }).click();
  await modal.waitFor({ state: 'hidden' });
  await reset.click();
  assert.equal((await diagram.boundingBox())!.width, original);
  await reply.getByRole('button', { name: 'Zoom out', exact: true }).click();
  assert.ok((await diagram.boundingBox())!.width < original);
  await frame.press('0');
  assert.equal((await diagram.boundingBox())!.width, original);
  await waitForImage(reply.getByRole('img', { name: 'a dot' }));
  // A picture from the web is not asked for until you say so.
  await reply.getByRole('button', { name: 'Load picture' }).waitFor();

  await reply.getByRole('button', { name: 'the draft' }).click();
  await sidePane(page).getByText('The last file I opened').waitFor();

  await reply.getByRole('button', { name: 'Run in a new terminal' }).click();
  await sidePane(page).locator('.xterm-rows').filter({ hasText: 'ran-42' }).waitFor();
});

test('a long thread mounts only the turns near the view and stays at its end', { timeout: 60_000 }, async (context) => {
  const [projectId, sessionId, secondId] = [randomUUID(), randomUUID(), randomUUID()];
  const { page } = await launchWorkbench(context, false, false, { prepareProfile: async (profile) => {
    await filesProfile(projectId, sessionId, secondId)(profile);
    const file = path.join(profile, 'workbench', 'threads.json');
    const saved = JSON.parse(await readFile(file, 'utf8')) as { sessions: { turns: unknown[] }[] };
    saved.sessions[0]!.turns = Array.from({ length: 150 }, (_, index) => ({ id: randomUUID(), prompt: `Question ${index}`,
      response: `Answer ${index}\n\n${'Some words in a paragraph. '.repeat(index % 7 * 8 + 1)}`, status: 'completed',
      ...index === 149 && { visuals: [{ id: randomUUID(), title: 'Choices', html: '<label><input type="checkbox"> Keep</label>' }] } }));
    await writeFile(file, JSON.stringify(saved));
  } });
  await openThread(page, 'Files conversation', 'Question 3');
  const log = page.getByRole('log', { name: 'Agent conversation' });
  await log.getByText('Answer 149', { exact: true }).waitFor();
  await reachedEnd(log);
  assert.ok(await log.getByRole('article').count() < 60);
  // A page the person has used stays mounted out of view, with its state.
  const choice = log.getByRole('figure', { name: 'Choices' }).frameLocator('iframe').getByRole('checkbox', { name: 'Keep' });
  await choice.check();
  await reachedEnd(log);
  await log.evaluate((element) => { element.scrollTop = 0; element.dispatchEvent(new Event('scroll')); });
  await log.getByText('Answer 0', { exact: true }).waitFor();
  assert.ok(await choice.isChecked());
  assert.ok(await log.getByRole('article').count() < 60);
  // Keys pressed inside a page stay in it, so focus goes back to the conversation.
  await log.focus();
  // Find searches the turns that are not mounted, and brings the chosen match into view.
  await page.keyboard.press('ControlOrMeta+f');
  const find = page.getByRole('search', { name: 'Find in thread' });
  const field = find.getByRole('searchbox', { name: 'Find in thread' });
  await field.fill('Answer 14');
  await find.getByText('1/11', { exact: true }).waitFor();
  await foundInView(page, 'Answer 14');
  await field.press('Shift+Enter');
  await find.getByText('11/11', { exact: true }).waitFor();
  await foundInView(page, 'Answer 149');
  await find.getByRole('list', { name: 'Matches' }).getByRole('button').nth(3).click();
  await find.getByText('4/11', { exact: true }).waitFor();
  await foundInView(page, 'Answer 142');
  await field.press('Escape');
  await find.waitFor({ state: 'hidden' });
  assert.equal(await page.evaluate(() => (CSS.highlights as unknown as Map<string, Set<Range>>).size), 0);
});

// Plays its replies through a fake Ollama.
test('interleaved reply keeps text, tool calls and HTML in order after relaunch', { timeout: 45_000, skip: !offeredNativeAgents.length && 'Local models are turned off' }, async (context) => {
  const server = createServer(async (req, res) => {
    if (req.url === '/api/show') return void res.end(JSON.stringify({ capabilities: ['completion', 'tools'] }));
    const body: Buffer[] = [];
    for await (const chunk of req) body.push(chunk as Buffer);
    const { messages, tools } = JSON.parse(Buffer.concat(body).toString()) as {
      messages: { role: string; content: string }[]; tools: { function: { name: string } }[];
    };
    const round = messages.filter(({ role }) => role === 'tool').length;
    const title = messages.at(-1)?.content.startsWith('Generate a short thread title');
    const content = title ? 'Progress check' : [
      'I’ll check the current count.', 'Three of four tasks are complete.',
      'I’ll confirm the remaining task.', 'One task remains: review the release notes.',
    ][round];
    const call = round === 1 ? { name: 'show_html', arguments: {
      title: 'Task progress',
      html: '<div style="display:flex;align-items:center;gap:12px"><progress style="flex:1" value="3" max="4"></progress><b>75%</b></div><label><input type="checkbox"> Reviewed</label>',
    } } : { name: tools[0]?.function.name, arguments: { text: round ? 'Review the release notes' : '3 of 4' } };
    res.setHeader('Content-Type', 'application/x-ndjson');
    res.end(JSON.stringify({ message: { role: 'assistant', content,
      ...(!title && round < 3 && { tool_calls: [{ function: call }] }) }, done: true, done_reason: 'stop' }) + '\n');
  });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  context.after(() => { server.closeAllConnections(); server.close(); });
  const { page, relaunch } = await launchWorkbench(context, false, false, { ollamaPort: (server.address() as AddressInfo).port });
  await addEcho(page);
  await page.getByRole('button', { name: 'New thread', exact: true }).click();
  await page.getByRole('textbox', { name: 'Message' }).fill('Show progress and check what remains.');
  await page.getByRole('button', { name: 'Send message', exact: true }).click();
  for (let i = 0; i < 2; i++) {
    await page.getByLabel('Arguments').getByText('fixture / Echo', { exact: true }).waitFor();
    await page.getByRole('button', { name: 'Allow once' }).click();
    if (!i) await page.frameLocator('iframe[title="Task progress"]').getByText('75%').waitFor();
  }

  async function verify(window: Page, name: string) {
    const log = window.getByRole('log', { name: 'Agent conversation' });
    await log.getByText('One task remains: review the release notes.').waitFor();
    await log.frameLocator('iframe[title="Task progress"]').getByText('75%').waitFor();
    await reachedEnd(log);
    const items = log.locator('.markdown-reply, section[aria-label="Tool calls"], iframe');
    const rows = await items.evaluateAll((nodes) => nodes.map((node) => ({
      y: node.getBoundingClientRect().top, label: node.matches('section') ? 'tool' : node.getAttribute('title') ?? node.textContent?.trim(),
    })));
    assert.deepEqual(rows.sort((a, b) => a.y - b.y).map(({ label }) => label), [
      'I’ll check the current count.', 'tool', 'Three of four tasks are complete.', 'Task progress',
      'I’ll confirm the remaining task.', 'tool', 'One task remains: review the release notes.',
    ]);
    if (process.env.YOKAI_SCREENSHOTS) await window.screenshot({
      path: path.join(process.env.YOKAI_SCREENSHOTS, name), animations: 'disabled', scale: 'css',
    });
  }
  await page.getByRole('heading', { name: 'Progress check', exact: true }).waitFor();
  await verify(page, 'interleaved.png');
  const expand = page.getByRole('button', { name: 'Expand page' });
  const checkbox = page.frameLocator('iframe[title="Task progress"]').getByRole('checkbox');
  await checkbox.check();
  await expand.click();
  const dialog = page.getByRole('dialog', { name: 'Task progress' });
  const frame = dialog.locator('iframe');
  await frame.waitFor();
  assert.equal(await frame.getAttribute('sandbox'), 'allow-scripts');
  assert.ok(await checkbox.isChecked());
  await checkViewerOverlay(dialog);
  // The frame fills the overlay apart from its padding and header.
  assert.ok(await frame.evaluate((el, box) => el.clientWidth >= box.width - 40 && el.clientHeight >= box.height - 90, (await dialog.boundingBox())!));
  if (process.env.YOKAI_SCREENSHOTS) await page.screenshot({
    path: path.join(process.env.YOKAI_SCREENSHOTS, 'html-overlay.png'), animations: 'disabled', scale: 'css',
  });
  await checkbox.uncheck();
  await checkbox.press('Escape');
  await dialog.waitFor({ state: 'hidden' });
  assert.ok(await expand.evaluate((button) => button === document.activeElement));
  assert.equal(await checkbox.isChecked(), false);
  await expand.click();
  const pan = dialog.getByRole('button', { name: 'Pan', exact: true });
  await pan.click();
  const client = await page.context().newCDPSession(page);
  await client.send('Input.synthesizePinchGesture', { x: 450, y: 300, scaleFactor: 2, gestureSourceType: 'mouse' });
  await client.detach();
  await page.waitForFunction(() => document.querySelector('[data-expanded-page] iframe')!.getBoundingClientRect().width > innerWidth * 1.5);
  const surface = dialog.getByRole('region', { name: 'Page' });
  const start = await surface.evaluate((box) => box.scrollLeft);
  await page.mouse.move(450, 300);
  await page.mouse.down();
  await page.mouse.move(390, 300, { steps: 4 });
  await page.mouse.up();
  assert.equal(await surface.evaluate((box) => box.scrollLeft), start + 60);
  await dialog.getByRole('button', { name: 'Reset zoom' }).click();
  await pan.click();
  await checkbox.check();
  await dialog.getByRole('button', { name: 'Close expanded page' }).click();
  await dialog.waitFor({ state: 'hidden' });
  assert.ok(await checkbox.isChecked());
  await verify(await relaunch(), 'interleaved-restored.png');
});

test('overflowing conversations keep space above the composer at the bottom', { timeout: 20_000 }, async (context) => {
  const { page } = await launchWorkbench(context);
  const message = page.getByRole('textbox', { name: 'Message' });
  const composer = page.getByRole('region', { name: 'Message composer' });
  const longPrompt = 'Long line\n'.repeat(45).trim();
  const send = page.getByRole('button', { name: 'Send message', exact: true });

  await page.getByRole('button', { name: 'New thread', exact: true }).click();
  await message.fill(longPrompt);
  await send.click();
  await page.getByRole('status').filter({ hasText: 'Response complete.' }).waitFor();
  await checkGap('Agent conversation');

  const log = page.getByRole('log', { name: 'Agent conversation' });
  const jump = page.getByRole('button', { name: 'Jump to latest', exact: true });
  const scrollToTop = () => log.evaluate((element) => { element.scrollTop = 0; element.dispatchEvent(new Event('scroll')); });
  assert.equal(await jump.count(), 0);
  await scrollToTop();
  await jump.waitFor();
  await message.fill(longPrompt);
  assert.equal(await log.evaluate((element) => element.scrollTop), 0);
  await jump.press('Enter');
  await jump.waitFor({ state: 'detached' });
  await reachedEnd(log);

  // A reply that arrives while older text is being read leaves the view where it is.
  await page.getByRole('combobox', { name: 'Scenario' }).click();
  await page.getByRole('option', { name: 'Tool activity', exact: true }).click();
  await message.fill('Work while I read');
  await send.click();
  const card = page.getByRole('region', { name: 'Approval required' });
  await card.waitFor();
  await scrollToTop();
  await card.getByRole('button', { name: 'Allow once' }).click();
  await page.getByRole('status').filter({ hasText: 'Response complete.' }).waitFor();
  assert.equal(await log.evaluate((element) => element.scrollTop), 0);
  await jump.waitFor();

  // Leaving a thread mid-read should keep its position and following mode.
  await page.getByRole('button', { name: 'New thread', exact: true }).click();
  await page.getByRole('heading', { name: /^What’s next/ }).waitFor();
  await page.locator('[data-thread] [data-row]').first().click();
  await jump.waitFor();
  assert.equal(await log.evaluate((element) => element.scrollTop), 0);

  async function checkGap(name: string) {
    const log = page.getByRole('log', { name });
    await reachedEnd(log);
    const latest = await log.getByRole('group').last().boundingBox();
    const input = await composer.boundingBox();
    assert.ok(latest && input);
    assert.ok(await log.evaluate((element) => element.scrollTop > 0));
    const gap = input.y - latest.y - latest.height;
    assert.ok(gap >= 23, `Expected about 24 px above the composer in ${name}, measured ${gap} px`);
  }
});

test('Home streams mock agent turns, persists across navigation, and supports approval, stopping and recovery', { timeout: 40_000 }, async (context) => {
  const { application, page } = await launchWorkbench(context);
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  const button = (name: string) => page.getByRole('button', { name, exact: true });
  const heading = (name: string) => page.getByRole('heading', { name, exact: true });
  const message = page.getByRole('textbox', { name: 'Message' });
  const scenario = page.getByRole('combobox', { name: 'Scenario' });
  const log = page.getByRole('log', { name: 'Agent conversation' });
  const complete = page.getByRole('status').filter({ hasText: 'Response complete.' });
  const firstThread = page.getByRole('link', { name: 'First prompt' });
  const secondThread = page.getByRole('link', { name: 'Second thread' });

  async function send(text: string, mode: 'reply' | 'approval' | 'failure' = 'reply') {
    const label = { reply: 'Reply', approval: 'Request approval', failure: 'Simulate failure' }[mode];
    await scenario.click();
    await page.getByRole('option', { name: label, exact: true }).click();
    await message.fill(text);
    await button('Send message').click();
    await button('Stop response').waitFor();
  }

  await button('New thread').click();
  // Observe the DOM before sending so the test can distinguish streaming from a final-only render.
  const streamed = page.evaluate(() => new Promise<boolean>((resolve) => {
    const observer = new MutationObserver(() => {
      const text = document.querySelector('[aria-label="Agent conversation"]')?.textContent ?? '';
      if (text.includes('Mock agent received your prompt.')) {
        observer.disconnect();
        resolve(!text.includes('Mock response complete.'));
      }
    });
    observer.observe(document.body, { subtree: true, childList: true, characterData: true });
    setTimeout(() => { observer.disconnect(); resolve(false); }, 5000);
  }));
  await message.fill('First prompt');
  await button('Send message').click();
  await heading('First prompt').waitFor();
  assert.equal(await streamed, true);
  await complete.waitFor();
  const userBubble = log.getByRole('group', { name: 'You', exact: true }).getByText('First prompt', { exact: true });
  const agentBubble = log.getByRole('group', { name: 'Mock', exact: true }).getByText(/Prompt: First prompt/).locator('..');
  async function bubbleStyle(bubble: typeof userBubble) {
    return bubble.evaluate((element) => {
      const turn = element.closest('article')!.getBoundingClientRect();
      const box = element.getBoundingClientRect();
      const style = getComputedStyle(element);
      const context = document.createElement('canvas').getContext('2d')!;
      context.fillStyle = style.backgroundColor;
      context.fillRect(0, 0, 1, 1);
      return {
        left: box.left - turn.left, right: turn.right - box.right,
        fill: style.backgroundColor, alpha: context.getImageData(0, 0, 1, 1).data[3]!,
      };
    });
  }
  const [userStyle, agentStyle] = await Promise.all([bubbleStyle(userBubble), bubbleStyle(agentBubble)]);
  assert.ok(userStyle.left > 0 && Math.abs(userStyle.right) < 1);
  assert.ok(Math.abs(agentStyle.left) < 1 && Math.abs(agentStyle.right) < 1);
  assert.equal(userStyle.alpha, 255);
  assert.equal(agentStyle.alpha, 0);

  const clipboard = () => application.evaluate(({ clipboard }) => clipboard.readText());
  const action = (name: string) => log.getByRole('button', { name, exact: true });
  await send('Second prompt');
  await complete.waitFor();
  await action('Copy message').first().press('Enter');
  await log.getByRole('button', { name: 'Copy message', exact: true }).first().and(page.locator('[data-status="copied"]')).waitFor();
  assert.equal(await clipboard(), 'First prompt');
  // Both rows wait for the pointer or the keyboard, and yours is under its bubble.
  const shows = async (name: string, opacity: string) => {
    const button = await action(name).first().elementHandle();
    await page.waitForFunction(([element, wanted]) => getComputedStyle((element as Element).parentElement!).opacity === wanted, [button, opacity] as const);
  };
  await page.mouse.move(0, 0);
  await shows('Copy reply', '0');
  await agentBubble.hover();
  await shows('Copy reply', '1');
  await userBubble.hover();
  await shows('Copy message', '1');
  const [bubbleBox, copyBox] = [(await log.locator('.conversation-message').first().boundingBox())!, (await action('Copy message').first().boundingBox())!];
  assert.ok(copyBox.y >= bubbleBox.y + bubbleBox.height);
  assert.deepEqual(await log.locator('time').allInnerTexts(), ['now', 'now', 'now', 'now']);
  await action('Copy reply').first().press('Enter');
  await action('Copy reply').first().and(page.locator('[data-status="copied"]')).waitFor();
  assert.match(await clipboard(), /Prompt: First prompt/);
  await message.fill('unrelated draft');
  await action('Edit and resend').first().press('Enter');
  assert.equal(await message.innerText(), 'unrelated draft\n\nFirst prompt');
  assert.equal(await action('Retry').count(), 1);
  await message.fill('unrelated draft');
  const turns = await log.getByRole('article').count();
  await action('Retry').press('Enter');
  assert.equal(await log.evaluate((element) => element === document.activeElement), true);
  await log.getByRole('article').nth(turns).waitFor();
  await complete.waitFor();
  assert.equal(await log.getByRole('article').count(), turns + 1);
  assert.equal(await message.innerText(), 'unrelated draft');
  await message.fill('Draft kept when switching');

  await button('New thread').click();
  assert.equal(await message.innerText(), '');
  await message.fill('Second thread');
  await button('Send message').click();
  await heading('Second thread').waitFor();
  await complete.waitFor();
  await send('Request a check', 'approval');
  await page.getByRole('region', { name: 'Approval required' }).waitFor();
  // The sidebar shows each thread's state beside its name.
  const threadStatus = (thread: typeof firstThread) => thread.getAttribute('aria-description');
  await secondThread.and(page.locator('[aria-description="Needs you"]')).waitFor();
  assert.equal(await threadStatus(firstThread), null);
  // One mark before the name, and nothing else about the state in the row.
  await secondThread.locator('[data-status="needs"]:first-child').waitFor();
  assert.equal(await secondThread.getByText('Needs you').count(), 0);
  assert.equal((await secondThread.boundingBox())!.height, 30);

  await firstThread.click();
  assert.equal(await message.innerText(), 'Draft kept when switching');
  await log.getByText(/Prompt: First prompt/).waitFor();
  await openSearch(page);
  const attention = page.getByRole('dialog', { name: 'Search' }).getByRole('group', { name: 'Needs you' });
  await attention.getByRole('option', { name: /Second thread.*Approval needed/ }).click();
  await button('Deny').click();
  await log.getByText(/Approval denied. The simulated check was skipped/).waitFor();
  await complete.waitFor();

  await send('Allow a check', 'approval');
  await button('Allow once').click();
  await log.getByText(/Approval received/).waitFor();
  await complete.waitFor();

  await send('Stop a check', 'approval');
  await button('Allow once').waitFor();
  await button('Stop response').click();
  await log.getByText('Response stopped.', { exact: true }).waitFor();
  assert.equal(await button('Allow once').isVisible(), false);

  await send('Fail a turn', 'failure');
  await log.getByText(/The mock agent simulated a failure/).waitFor();
  await secondThread.and(page.locator('[aria-description="Failed"]')).waitFor();
  await send('Try again');
  await secondThread.and(page.locator('[aria-description="Running"]')).waitFor();
  await log.getByText(/Prompt: Try again/).waitFor();
  await complete.waitFor();
  await secondThread.and(page.locator(':not([aria-description])')).waitFor();
  // A finished thread shows only its title.
  assert.equal(await secondThread.locator('[data-status], svg').count(), 0);
  await page.reload();
  await heading('Second thread').waitFor();
  await log.getByText(/Prompt: Try again/).waitFor();
  assert.deepEqual(errors, []);
});

test('the mock activity scenario shows reasoning between tool calls on one timeline', async (context) => {
  const { page } = await launchWorkbench(context);
  await page.getByRole('textbox', { name: 'Message' }).fill('First prompt');
  await page.getByRole('button', { name: 'Send message' }).click();
  await page.getByRole('status').filter({ hasText: 'Response complete.' }).waitFor();
  await page.getByRole('combobox', { name: 'Scenario' }).click();
  await page.getByRole('option', { name: 'Tool activity', exact: true }).click();
  await page.getByRole('textbox', { name: 'Message' }).fill('Fix the flaky test');
  await page.getByRole('button', { name: 'Send message' }).click();
  const log = page.getByRole('log', { name: 'Agent conversation' });
  // The running plan is the top row of the message box.
  const plan = page.getByRole('region', { name: 'Agent plan' });
  await plan.getByText('Find why the test is flaky').waitFor();
  assert.equal(await log.getByRole('region', { name: 'Agent plan' }).count(), 0);
  await plan.getByRole('button').press('Enter');
  await plan.getByText('Check the fix').waitFor();
  const card = page.getByRole('region', { name: 'Approval required' });
  await card.waitFor();
  assert.equal(await log.getByRole('region', { name: 'Approval required' }).count(), 0);
  assert.equal(await plan.count(), 0);
  // It takes the focus the message box had, on itself, so that a plain Enter answers nothing.
  assert.equal(await card.evaluate((element) => element === document.activeElement), true);
  await card.getByRole('button', { name: 'Allow once', disabled: false }).waitFor();
  await card.press('Enter');
  await log.press('ControlOrMeta+Enter');
  assert.equal(await card.count(), 1);
  // A button's label and key hint sit together in the middle.
  for (const name of ['Deny', 'Allow once']) {
    const offset = await card.getByRole('button', { name }).evaluate((button) => {
      const range = document.createRange();
      range.selectNodeContents(button);
      const [label, box] = [range.getBoundingClientRect(), button.getBoundingClientRect()];
      return (label.left - box.left) - (box.right - label.right);
    });
    assert.ok(Math.abs(offset) <= 1, `${name} is ${offset}px off center`);
  }
  // A short window shrinks the operation details, never the decision.
  await page.setViewportSize({ width: 720, height: 520 });
  const bottom = async (target: Locator) => { const box = (await target.boundingBox())!; return box.y + box.height; };
  const composer = page.getByRole('region', { name: 'Message composer' });
  const files = sidePane(page);
  // The card takes the place of the message box.
  assert.equal(await page.getByRole('textbox', { name: 'Message' }).count(), 0);
  assert.ok(await bottom(card.getByRole('button', { name: 'Allow once' })) <= await bottom(composer));
  const floating = (await files.boundingBox())!;
  assert.ok(floating.y <= 1 && Math.abs(floating.x + floating.width - 720) <= 1, 'Files stays on the right');
  assert.ok(await bottom(composer) <= 520);
  await page.setViewportSize({ width: 1280, height: 800 });
  const changed = log.getByRole('region', { name: 'Changed files' });
  assert.equal(await changed.count(), 0);
  // The card and the header say it needs you, so the thread shows nothing live.
  assert.equal(await log.locator('[data-live]').count(), 0);
  await page.getByText('Needs you', { exact: true }).last().waitFor();
  const timeline = log.getByRole('region', { name: 'Tool calls' });
  // One header stands for the finished calls. The one that waits is in the card.
  const header = log.locator('[data-turn-summary]').last();
  assert.match(await header.innerText(), /^Edited sample\.test\.ts, read sample\.test\.ts\s+\+2 −1$/);
  assert.equal(await header.getAttribute('aria-expanded'), 'false');
  assert.equal(await timeline.count(), 0);
  await header.press('Enter');
  await timeline.locator('.activity-step').nth(3).waitFor();
  const steps = await timeline.locator('.activity-step').allInnerTexts();
  assert.equal(steps.length, 4);
  assert.match(steps[0]!, /only fails on a second run/);
  assert.match(steps[1]!, /Read\s+sample\.test\.ts/);
  assert.match(steps[2]!, /same file/);
  assert.match(steps[3]!, /Edited\s+sample\.test\.ts[\s\S]*\+2 −1/);
  await timeline.getByRole('button', { name: /^Edit sample test/ }).locator('[data-file-icon="typescript-test"]').waitFor();
  await card.getByRole('button', { name: 'Deny' }).focus();
  await page.keyboard.press('ControlOrMeta+Enter');
  await card.waitFor({ state: 'detached' });
  await page.getByRole('status').filter({ hasText: 'Request approved' }).waitFor({ state: 'attached' });
  await timeline.getByLabel('Shell details').waitFor();
  await log.getByText(/Mock activity complete/).waitFor();
  await changed.getByText('1 file changed').waitFor();
  assert.match(await changed.getByRole('listitem').innerText(), /sample\.test\.ts\s*\+2\s*−1/);
  const activity = log.locator('[data-turn-summary]').last();
  assert.match(await activity.innerText(), /^Edited sample\.test\.ts, ran 1 command, read sample\.test\.ts$/);
  assert.equal(await log.locator('[data-live]').count(), 0);
  assert.equal(await activity.getAttribute('aria-expanded'), 'true');
  const runRow = timeline.getByRole('button', { name: /^Run tests.*Completed$/ });
  assert.equal(await runRow.getAttribute('aria-expanded'), 'false');
  await timeline.getByRole('button', { name: /^Edit sample test.*Completed$/ }).press('Enter');
  await runRow.press('Enter');
  await timeline.getByLabel('Shell details').waitFor();
  // The line's icon starts where the reply does. Inside the card, past its border and inset, thoughts and call icons share one edge.
  const left = async (target: Locator) => (await target.boundingBox())!.x;
  const edge = await left(log.locator('.markdown-reply:not(.activity-step *)').last());
  for (const [target, inset] of [[activity.locator('svg').first(), 0], [runRow.locator('svg').first(), 13], [timeline.getByText(/only fails on a second run/), 13]] as const) {
    assert.ok(Math.abs(await left(target) - edge - inset) <= 1, `starts at ${await left(target)}, the reply at ${edge}`);
  }
  assert.equal(await timeline.locator('.ui-status').count(), 0);
  // Diff lines are one text line tall.
  assert.ok((await timeline.locator('[aria-label^="Changes to"] tbody tr').first().boundingBox())!.height <= 22);
  // Saving a position before any change is selected is accepted.
  await timeline.getByRole('radio', { name: 'Split', exact: true }).click();
  await delay(300);
  assert.equal(await timeline.getByRole('alert').count(), 0);
  // Split lines wrap inside their columns.
  assert.ok(await timeline.locator('[aria-label^="Changes to"]').first().evaluate((element) => element.scrollWidth <= element.clientWidth));
  await timeline.getByRole('radio', { name: 'Unified', exact: true }).click();
  assert.equal(await activity.getByText('All succeeded').count(), 0);
  const column = (await log.boundingBox())!;
  const right = column.x + column.width;
  for (const box of await timeline.locator('.activity-step, .activity-step *').evaluateAll((nodes) =>
    nodes.map((node) => node.getBoundingClientRect().right))) assert.ok(box <= right + 1, 'timeline stays inside the conversation column');
  await page.setViewportSize({ width: 640, height: 800 });
  assert.ok(await log.evaluate((element) => element.scrollWidth <= element.clientWidth), 'long commands do not scroll the conversation');
  // Narrowing the window shut the side pane.
  await files.waitFor({ state: 'hidden' });
  await page.getByRole('textbox', { name: 'Message' }).fill('Fix it again');
  await page.getByRole('button', { name: 'Send message' }).click();
  await card.getByRole('button', { name: 'Allow once', disabled: false }).focus();
  await page.keyboard.press('Escape');
  await log.getByText(/The simulated tests were not run/).waitFor();
});

test('streamed replies reveal word by word and fade in', { timeout: 40_000 }, async (context) => {
  const { page } = await launchWorkbench(context);
  await page.getByRole('button', { name: 'New thread', exact: true }).click();
  const message = page.getByRole('textbox', { name: 'Message' });
  const log = page.getByRole('log', { name: 'Agent conversation' });
  const complete = page.getByRole('status').filter({ hasText: 'Response complete.' });
  // Collects every state the newest reply passes through.
  const watch = () => page.evaluate(() => {
    const seen = { texts: [] as string[], animations: [] as string[] };
    (window as unknown as { seen: typeof seen }).seen = seen;
    new MutationObserver(() => {
      const replies = document.querySelectorAll('[aria-label="Agent conversation"] .markdown-reply');
      const reply = replies[replies.length - 1];
      if (reply?.textContent) seen.texts.push(reply.textContent);
      const word = reply?.querySelector('.stream-word');
      if (word) seen.animations.push(getComputedStyle(word).animationName);
    }).observe(document.body, { subtree: true, childList: true, characterData: true });
  });
  const seen = () => page.evaluate(() => (window as unknown as { seen: { texts: string[]; animations: string[] } }).seen);
  // The first chunk shows at once; the second, `Prompt: Stream …`, is what gets revealed word by word.
  const partial = (text: string) => text.startsWith('Mock') && /Prompt:( Stream)?$/.test(text.trim());

  await watch();
  await message.fill('Stream this');
  await page.getByRole('button', { name: 'Send message' }).click();
  await complete.waitFor();
  await log.getByText('Mock response complete.', { exact: true }).waitFor();
  const moving = await seen();
  assert.ok(moving.texts.some(partial), 'the first chunk arrives a few words at a time');
  assert.ok(moving.animations.includes('stream-in'));
  // A settled reply is plain text again.
  await log.locator('.stream-word').first().waitFor({ state: 'detached' });

  // The view stays at the end while a tall reply is still being revealed.
  await message.fill('Long line\n'.repeat(45).trim());
  await page.getByRole('button', { name: 'Send message' }).click();
  await log.getByText('Mock response complete.', { exact: true }).nth(1).waitFor();
  await log.locator('.stream-word').first().waitFor({ state: 'detached' });
  await reachedEnd(log);
  assert.equal(await page.getByRole('button', { name: 'Jump to latest' }).count(), 0);

  await page.emulateMedia({ reducedMotion: 'reduce' });
  await watch();
  await message.fill('Stream calmly');
  await page.getByRole('button', { name: 'Send message' }).click();
  await log.getByText('Mock response complete.', { exact: true }).nth(2).waitFor();
  const still = await seen();
  assert.equal(still.texts.some(partial), false);
  assert.deepEqual(still.animations, []);
});

test('a running turn has one live status, with the mark, and no duration on a plain reply', { timeout: 30_000 }, async (context) => {
  const { page } = await launchWorkbench(context);
  const message = page.getByRole('textbox', { name: 'Message' });
  const send = page.getByRole('button', { name: 'Send message' });
  const log = page.getByRole('log', { name: 'Agent conversation' });
  const composer = page.getByRole('region', { name: 'Message composer' });
  const live = log.locator('[data-live]');
  const eyes = () => live.locator('.spirit-look').evaluate((element) => getComputedStyle(element).animationName);

  const draftTop = (await composer.boundingBox())!.y;
  await message.fill('One status');
  await send.click();
  await live.getByText('Thinking', { exact: true }).waitFor();
  assert.equal(await eyes(), 'spirit-look');
  assert.equal(await composer.getByText(/Responding|Awaiting approval/).count(), 0);
  // The writing itself is the status once text arrives.
  await log.getByText(/Mock agent received your prompt/).waitFor();
  assert.equal(await live.count(), 0);
  await page.getByRole('status').filter({ hasText: 'Response complete.' }).waitFor();
  assert.equal(await log.getByText(/Work(ed|ing) for/).count(), 0);
  assert.equal(await live.count(), 0);

  await page.emulateMedia({ reducedMotion: 'reduce' });
  assert.ok((await composer.boundingBox())!.y > draftTop);
  await message.fill('Stay still');
  await send.click();
  await live.getByText('Thinking', { exact: true }).waitFor();
  assert.equal(await eyes(), 'none');
  assert.equal(await log.locator('.conversation-message').last().evaluate((node) => getComputedStyle(node).transitionDuration), '0s');
  await composer.getByRole('button', { name: 'Stop response' }).waitFor();
});

test('the view glides to the end while a reply grows, and stays put once you scroll up', { timeout: 30_000 }, async (context) => {
  const { page } = await launchWorkbench(context);
  const message = page.getByRole('textbox', { name: 'Message' });
  const send = page.getByRole('button', { name: 'Send message' });
  const log = page.getByRole('log', { name: 'Agent conversation' });
  const words = log.locator('.stream-word');
  await message.fill('Long line\n'.repeat(45).trim());
  await send.click();
  await page.getByRole('status').filter({ hasText: 'Response complete.' }).waitFor();
  await words.first().waitFor({ state: 'detached' });
  await reachedEnd(log);

  await message.fill('Streaming should feel calm and steady, a few words at a time. '.repeat(14).trim());
  await send.click();
  await words.first().waitFor();
  // The largest move between two frames while the reply is revealed.
  const largest = await log.evaluate((element) => new Promise<number>((resolve) => {
    let top = element.scrollTop;
    let most = 0;
    const sample = () => {
      most = Math.max(most, element.scrollTop - top);
      top = element.scrollTop;
      if (element.querySelector('.stream-word')) requestAnimationFrame(sample);
      else resolve(most);
    };
    requestAnimationFrame(sample);
  }));
  assert.ok(largest < 16, `the view jumped ${largest}px in one frame`);
  await reachedEnd(log);
  assert.equal(await page.getByRole('button', { name: 'Jump to latest' }).count(), 0);

  // Even a small scroll up lets go of the end.
  await log.hover();
  await page.mouse.wheel(0, -30);
  await delay(300);
  const gap = await log.evaluate((element) => element.scrollHeight - element.clientHeight - element.scrollTop);
  assert.ok(gap >= 20, `the view pulled back to ${gap}px from the end`);
});
