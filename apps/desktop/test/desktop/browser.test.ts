import assert from 'node:assert/strict';
import { writeFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import path from 'node:path';
import { test } from 'node:test';
import type { TestContext } from 'node:test';
import type { ElectronApplication, Page } from 'playwright-core';
import { addProject, launchWorkbench, sidePane } from './workbench';

const shop = `<!doctype html><title>Checkout</title><meta name="viewport" content="width=device-width">
<body style="background:#fff;color:#111;font:14px sans-serif"><h1>Your order</h1><p id="total">Total $40</p>
<label>Discount code <input id="code"></label> <button id="apply">Apply</button>
<label>Password <input type="password" value="hunter2"></label>
<a href="/other" target="_blank">Delivery terms</a> <a href="/file.zip" download>Get the invoice</a>
<div style="height:2000px"></div><p>The end</p>
<script>apply.onclick = (event) => { total.textContent = code.value === 'SAVE10' && event.isTrusted ? 'Total $36' : 'Wrong code'; console.error('discount', code.value); };</script>`;

async function site(context: TestContext) {
  const server = createServer((request, response) => {
    if (request.url === '/file.zip') return void response.writeHead(200, { 'content-type': 'application/zip', 'content-disposition': 'attachment' }).end('zip');
    if (request.url === '/away') return void response.writeHead(302, { location: 'http://shop.invalid/' }).end();
    if (request.url?.startsWith('/broken')) return void response.writeHead(503).end();
    if (request.url === '/agent') return void response.writeHead(200, { 'content-type': 'text/html' }).end(`<!doctype html><title>Agent</title><meta name="viewport" content="width=device-width"><p>${request.headers['user-agent']}</p>`);
    if (request.url === '/wide') return void response.writeHead(200, { 'content-type': 'text/html' }).end('<!doctype html><title>Wide</title><button id="far" style="margin:600px 0 0 700px" onclick="this.textContent = \'Pressed\'">Far away</button><p style="height:3000px"></p>');
    if (request.url === '/loads') return void response.writeHead(200, { 'content-type': 'text/html' }).end(`<!doctype html><title>Loads</title><script>console.log('said hello'); fetch('/broken?id=7', { method: 'POST' }); fetch('/fine');</script>`);
    if (request.url === '/errors') return void response.writeHead(200, { 'content-type': 'text/html' }).end(`<!doctype html><title>Errors</title><script>
      console.warn('only a warning'); for (let i = 0; i < 3; i++) console.error('token=abc123 was refused'); fetch('/broken'); import('/broken.js').catch(() => {}); fetch('/uncached', { cache: 'only-if-cached', mode: 'same-origin' }).catch(() => {});</script>`);
    response.writeHead(200, { 'content-type': 'text/html' }).end(request.url === '/other' ? '<!doctype html><title>Delivery terms</title><meta name="viewport" content="width=device-width"><h1>Two days</h1>' : shop);
  });
  await new Promise<void>((resolve) => { server.listen(0, '127.0.0.1', resolve); });
  context.after(() => { server.closeAllConnections(); server.close(); });
  return `http://localhost:${(server.address() as AddressInfo).port}`;
}

/** What Electron has over the window: each web page's address, whether it shows, and its place. */
const views = (application: ElectronApplication) => application.evaluate(({ BrowserWindow }) =>
  BrowserWindow.getAllWindows()[0]!.contentView.children.flatMap((view) => 'webContents' in view
    ? [{ url: (view as Electron.WebContentsView).webContents.getURL(), shown: view.getVisible(), bounds: view.getBounds() }] : [])
    .filter(({ url }) => /^https?:/.test(url)));
async function until(check: () => Promise<boolean>, what: string) {
  for (const end = Date.now() + 6000; Date.now() < end;) {
    if (await check()) return;
    await new Promise((resolve) => { setTimeout(resolve, 50); });
  }
  assert.fail(`Never happened: ${what}`);
}
/** Runs code in the web page itself. */
const inPage = <T>(application: ElectronApplication, title: string, code: string) => application.evaluate(({ webContents }, [name, script]) =>
  webContents.getAllWebContents().find((contents) => contents.getTitle() === name && /^https?:/.test(contents.getURL()))!.executeJavaScript(script!), [title, code]) as Promise<T>;

async function chooseSize(page: Page, name: RegExp) {
  await page.getByRole('button', { name: 'Page options' }).click();
  if (!name.test('Rotate')) await page.getByRole('menuitem', { name: /^Page size/ }).click();
  await page.getByRole('menu').getByText(name).last().click();
}

async function thread(page: Page) {
  await page.getByRole('button', { name: 'New thread', exact: true }).and(page.locator(':enabled')).click();
  const send = async (text: string) => {
    await page.getByRole('textbox', { name: 'Message' }).fill(text);
    await page.getByRole('button', { name: 'Send message', exact: true }).click();
  };
  return { send, browse: (...steps: [string, object?][]) => send(`Browse ${JSON.stringify(steps)}`), log: page.getByRole('log', { name: 'Agent conversation' }) };
}

test('an agent opens a local page, uses it and sees it, beside the chat', { timeout: 60_000 }, async (context) => {
  const address = await site(context);
  const { application, page } = await launchWorkbench(context, 'mcp');
  const { browse, log } = await thread(page);
  const composer = page.getByRole('textbox', { name: 'Message' });
  await browse(['browser_open', { url: address }], ['browser_read'], ['browser_type', { ref: 'name:Discount code', text: 'SAVE10' }],
    ['browser_click', { ref: 'name:Apply' }], ['browser_read'], ['browser_console'], ['browser_picture'], ['browser_scroll', { to: 'bottom' }]);
  await composer.click();
  await log.getByText('Browsing over.').waitFor({ timeout: 30_000 });
  const said = await log.innerText();
  assert.match(said, /Total \$36/);
  assert.match(said, /discount SAVE10/);
  assert.match(said, /image\/jpeg \d{4,}/);
  assert.match(said, /Scrolled to 100%/);
  assert.match(said, /filled in, not shown/);
  assert.doesNotMatch(said, /hunter2|yokai__browser/);
  // Working on the page never takes the keyboard from the person.
  assert.equal(await composer.evaluate((node) => node === document.activeElement), true);

  await page.getByRole('tab', { name: 'Checkout' }).waitFor();
  const content = page.getByRole('group', { name: 'Page content' });
  await until(async () => {
    const [at] = await views(application);
    const box = await content.boundingBox();
    return Boolean(at?.shown && box && Math.abs(at.bounds.x - box.x) <= 1 && Math.abs(at.bounds.y - box.y) <= 1 && Math.abs(at.bounds.width - box.width) <= 1);
  }, 'the page is over its place in the pane');
  // The turn is over, so nobody else has the page.
  assert.equal(await page.getByRole('button', { name: 'Take over' }).count(), 0);

  // A menu over the page gets a picture of it to sit on.
  await page.getByRole('button', { name: 'Page options' }).click();
  await content.locator('img').waitFor({ state: 'attached' });
  await until(async () => !(await views(application))[0]!.shown, 'the page makes way for the menu');
  // A bright page must not show through the menu.
  assert.equal(await page.getByRole('menu').evaluate((node) => getComputedStyle(node).backdropFilter), 'none');
  await page.getByRole('menuitem', { name: 'Add picture to message' }).click();
  await page.getByRole('button', { name: 'Remove localhost.jpg' }).waitFor();
  await until(async () => (await views(application))[0]!.shown, 'the page is back');
  await inPage(application, 'Checkout', 'document.cookie = "seen=1"');
  await page.getByRole('button', { name: 'Page options' }).click();
  await page.getByRole('menuitem', { name: 'Clear browsing data' }).click();
  await page.getByRole('alertdialog').getByRole('button', { name: 'Clear browsing data' }).click();
  await page.getByRole('alertdialog').waitFor({ state: 'detached' });
  await until(async () => await inPage(application, 'Checkout', 'document.cookie').catch(() => 'loading') === '', 'cookies are gone');

  // A link that wants a window gets a tab, and a download is refused.
  await browse(['browser_scroll', { to: 'top' }], ['browser_read'], ['browser_click', { ref: 'name:Get the invoice' }], ['browser_click', { ref: 'name:Delivery terms' }], ['browser_read']);
  await page.getByRole('tab', { name: 'Delivery terms' }).waitFor({ timeout: 20_000 });
  await log.getByText(/Two days/).waitFor();
  await page.getByRole('tab', { name: 'Checkout' }).click();
  await page.getByText(/does not download files/).waitFor();
});

test('a website is asked about once in a thread, and a refusal keeps the agent out', { timeout: 60_000 }, async (context) => {
  const { application, page } = await launchWorkbench(context, 'mcp');
  // Nothing here leaves the machine: these names are answered by the test.
  await application.evaluate(({ session }) => {
    session.fromPartition('persist:yokai-browser').protocol.handle('https', (request) => new Response(
      `<!doctype html><title>${new URL(request.url).host}</title><h1>Hello from ${new URL(request.url).host}</h1><a href="https://second.test/">Next</a>`, { headers: { 'content-type': 'text/html' } }));
  });
  const { browse, log } = await thread(page);
  await browse(['browser_open', { url: 'first.test' }], ['browser_read'], ['browser_click', { ref: 'name:Next' }], ['browser_read']);
  await page.getByText('Use first.test?').first().waitFor();
  assert.deepEqual(await views(application), []);
  await page.getByRole('button', { name: 'Allow in this thread' }).click();
  await log.getByText(/Hello from first\.test/).waitFor({ timeout: 15_000 });
  // Following a link to another site asks again, before the agent sees it.
  await page.getByText('Use second.test?').first().waitFor();
  assert.doesNotMatch(await log.innerText(), /Hello from second/);
  await page.getByRole('button', { name: 'Deny' }).click();
  await log.getByText('Browsing over.').waitFor();
  assert.equal(await log.getByText(/did not allow second\.test/).count() > 0, true);
  // The read after it was refused without another question.
  assert.doesNotMatch(await log.innerText(), /Hello from second/);
});

test('the person can take a page over, and browse without an agent', { timeout: 60_000 }, async (context) => {
  const address = await site(context);
  const { application, page } = await launchWorkbench(context, 'mcp');
  const { browse, log } = await thread(page);
  await browse(['browser_open', { url: address }], ['browser_read'], ...Array.from({ length: 6 }, (): [string, object] => ['browser_type', { ref: 'name:Discount code', text: 'A' }]),
    ['browser_type', { ref: 'name:Discount code', text: 'LAST' }]);
  await page.getByRole('button', { name: 'Take over' }).click();
  await page.getByText('Grok Build is paused').waitFor();
  await new Promise((resolve) => { setTimeout(resolve, 1500); });
  assert.notEqual(await inPage(application, 'Checkout', 'code.value'), 'LAST');
  assert.equal(await log.getByText('Browsing over.').count(), 0);
  await page.getByRole('button', { name: 'Hand back' }).click();
  await log.getByText('Browsing over.').waitFor({ timeout: 30_000 });
  assert.equal(await inPage(application, 'Checkout', 'code.value'), 'LAST');

  // The page is sandboxed and is told no by every device.
  assert.equal(await inPage(application, 'Checkout', 'typeof require + typeof process + typeof window.yokai'), 'undefinedundefinedundefined');
  assert.equal(await inPage(application, 'Checkout', 'Notification.requestPermission()'), 'denied');

  const input = page.getByRole('textbox', { name: 'Address' });
  await input.fill('not an address');
  await input.press('Enter');
  await page.getByText('Enter a web address, such as example.com.').waitFor();
  await input.fill(`${address.replace('http://', '')}/other`);
  await input.press('Enter');
  await page.getByRole('tab', { name: 'Delivery terms' }).waitFor();
  await page.getByRole('region', { name: 'Web page' }).getByRole('button', { name: 'Back' }).click();
  await page.getByRole('tab', { name: 'Checkout' }).waitFor();
  await input.fill('localhost:9');
  await input.press('Enter');
  await page.getByRole('heading', { name: 'Page did not open' }).waitFor();
  assert.equal((await views(application)).some(({ shown }) => shown), false);
});

test('an agent is told which requests of a page failed', { timeout: 60_000 }, async (context) => {
  const address = await site(context);
  const { page } = await launchWorkbench(context, 'mcp');
  const { browse, log } = await thread(page);
  await browse(['browser_open', { url: `${address}/loads` }], ['browser_requests'], ['browser_requests', { all: true }], ['browser_console'], ['browser_console', { all: true }]);
  await log.getByText('Browsing over.').waitFor({ timeout: 30_000 });
  const said = (await log.innerText()).split('ok: ').slice(1);
  assert.match(said[1]!, /POST http:\/\/localhost:\d+\/broken\?id=7 \(xhr\): 503/);
  assert.doesNotMatch(said[1]!, /fine/);
  assert.match(said[2]!, /GET \S+\/fine \(xhr\): 200/);
  assert.doesNotMatch(said[3]!, /said hello/);
  assert.match(said[4]!, /said hello/);
});

test('local addresses open beside the chat, and the tabs return after a restart', { timeout: 90_000 }, async (context) => {
  const address = await site(context);
  const { page, relaunch, current } = await launchWorkbench(context, 'mcp', false, { terminal: true });
  const { send, log } = await thread(page);
  await send(`Say See [the shop](${address}/).`);
  const link = log.getByRole('link', { name: 'the shop' });
  await link.click();
  const pane = sidePane(page);
  await pane.getByRole('tab', { name: 'Checkout' }).waitFor();
  // The page that is open already is shown again.
  await link.click();
  assert.equal(await pane.getByRole('tab', { name: 'Checkout' }).count(), 1);

  await page.keyboard.press(process.platform === 'darwin' ? 'Meta+j' : 'Control+j');
  await pane.locator('.xterm-rows').filter({ hasText: '$' }).waitFor();
  await page.keyboard.type(`clear; echo "at ${address}/other"`);
  await page.keyboard.press('Enter');
  const row = pane.locator('.xterm-rows > div').filter({ hasText: /^at http/ });
  await row.waitFor();
  const box = (await row.boundingBox())!;
  await page.mouse.move(box.x + 60, box.y + box.height / 2, { steps: 4 });
  await page.waitForTimeout(200);
  await page.mouse.click(box.x + 62, box.y + box.height / 2);
  await pane.getByRole('tab', { name: 'Delivery terms' }).waitFor();

  const again = await relaunch();
  const returned = sidePane(again);
  await returned.getByRole('tab', { name: 'Delivery terms' }).waitFor({ timeout: 10_000 });
  await returned.getByRole('tab', { name: 'Checkout' }).waitFor();
  await until(async () => (await views(current())).some(({ url, shown }) => shown && url.endsWith('/other')), 'the page on screen loads');
  // The other one waits until it is looked at.
  assert.equal((await views(current())).length, 1);
  await returned.getByRole('tab', { name: 'Checkout' }).click();
  await until(async () => (await views(current())).some(({ url, shown }) => shown && url === `${address}/`), 'the other page loads when shown');
  await returned.getByRole('tab', { name: 'Checkout' }).press('Delete');
  await returned.getByRole('tab', { name: 'Checkout' }).waitFor({ state: 'detached' });
  const last = await relaunch();
  await sidePane(last).getByRole('tab', { name: 'Delivery terms' }).waitFor({ timeout: 10_000 });
  assert.equal(await sidePane(last).getByRole('tab', { name: 'Checkout' }).count(), 0);
});

test('a page is shown at a phone’s or a desktop’s size, for the person and for agents', { timeout: 90_000 }, async (context) => {
  const address = await site(context);
  const { application, page } = await launchWorkbench(context, 'mcp');
  const { browse, log } = await thread(page);
  await browse(['browser_open', { url: address }], ['browser_size', { size: 'desktop' }], ['browser_read'], ['browser_type', { ref: 'name:Discount code', text: 'SAVE10' }],
    ['browser_click', { ref: 'name:Apply' }], ['browser_read']);
  await log.getByText('Browsing over.').waitFor({ timeout: 30_000 });
  const said = await log.innerText();
  assert.match(said, /The page is now 1440 wide/);
  // The click lands on a page drawn smaller than it is.
  assert.match(said, /Total \$36/);
  const width = (title = 'Checkout') => inPage<number>(application, title, 'innerWidth');
  assert.equal(await width(), 1440);

  const choose = async (name: RegExp) => {
    await chooseSize(page, name);
  };
  await choose(/^Phone$/);
  await until(async () => await width() === 390, 'the page is as wide as a phone');
  const device = (title = 'Checkout') => inPage<[number, boolean, boolean]>(application, title, '[navigator.maxTouchPoints, matchMedia("(hover: none) and (pointer: coarse)").matches, /Android.*Mobile/.test(navigator.userAgent)]');
  await until(async () => JSON.stringify(await device()) === '[5,true,true]', 'the page’s browser is a phone');
  assert.equal(await width(), 390, 'The open page follows its viewport tag');
  // An agent's click is a touch, and still a click.
  await inPage(application, 'Checkout', 'window.felt = []; for (const type of ["touchstart", "click"]) addEventListener(type, () => felt.push(type), true)');
  await browse(['browser_read'], ['browser_type', { ref: 'name:Discount code', text: 'SAVE' }], ['browser_click', { ref: 'name:Apply' }]);
  await until(async () => await inPage(application, 'Checkout', 'total.textContent') === 'Wrong code', 'the agent’s touch lands');
  await log.getByText('Browsing over.').nth(1).waitFor();
  assert.deepEqual(await inPage(application, 'Checkout', 'felt'), ['touchstart', 'click']);
  // The agent leaving does not take the phone with it.
  assert.deepEqual(await device(), [5, true, true]);
  const content = page.getByRole('group', { name: 'Page content' });
  await until(async () => {
    const [at] = await views(application);
    const box = await content.boundingBox();
    return Boolean(at?.shown && box && Math.abs(at.bounds.x - box.x) <= 1 && Math.abs(at.bounds.width - box.width) <= 1 && at.bounds.width <= 390);
  }, 'the page is over its place');
  // Another page in the tab keeps the size.
  const input = page.getByRole('textbox', { name: 'Address' });
  await input.fill(`${address}/other`);
  await input.press('Enter');
  await page.getByRole('tab', { name: 'Delivery terms' }).waitFor();
  await until(async () => await width('Delivery terms') === 390, 'the size stays');
  await input.fill(`${address}/agent`);
  await input.press('Enter');
  await page.getByRole('tab', { name: 'Agent' }).waitFor();
  assert.match(await inPage(application, 'Agent', 'document.body.textContent'), /Android.* Mobile /);
  assert.equal(await inPage(application, 'Agent', 'navigator.userAgentData?.mobile'), true);
  assert.deepEqual(await device('Agent'), [5, true, true]);
  await page.getByRole('region', { name: 'Web page' }).getByRole('button', { name: 'Back', exact: true }).click();
  await page.getByRole('tab', { name: 'Delivery terms' }).waitFor();
  await choose(/^Rotate$/);
  await until(async () => await width('Delivery terms') === 844, 'the phone is on its side');
  await choose(/^Fit to pane$/);
  await until(async () => await width('Delivery terms') === (await views(application))[0]!.bounds.width, 'the page fills the pane');
  await until(async () => JSON.stringify(await device('Delivery terms')) === '[0,false,false]', 'the browser is itself again');
});

test('a phone draws a page without a viewport tag small, and an agent still hits what it aims at', { timeout: 60_000 }, async (context) => {
  const address = await site(context);
  const { application, page } = await launchWorkbench(context, 'mcp');
  const { browse, log } = await thread(page);
  await browse(['browser_open', { url: `${address}/wide` }], ['browser_size', { size: 'phone' }], ['browser_read'], ['browser_click', { ref: 'name:Far away' }], ['browser_read']);
  await log.getByText('Browsing over.').waitFor({ timeout: 30_000 });
  assert.equal(await inPage(application, 'Wide', 'innerWidth'), 980);
  assert.equal(await inPage(application, 'Wide', 'far.textContent'), 'Pressed');
  assert.match(await log.innerText(), /980 wide.+no viewport tag/);
});

test('a page’s errors are counted, read and put in the message', { timeout: 60_000 }, async (context) => {
  const address = await site(context);
  const { application, page } = await launchWorkbench(context, 'mcp');
  const { send, log } = await thread(page);
  await send(`Say [the shop](${address}/errors)`);
  await log.getByRole('link', { name: 'the shop' }).click();
  // The warning is no error, and what Chromium logs of a failed request is not a second one.
  const count = page.getByRole('button', { name: '3 page errors', exact: true });
  await count.click();
  const rows = page.getByRole('list', { name: 'Page errors' }).getByRole('listitem');
  await rows.nth(2).waitFor();
  const listed = (await rows.allInnerTexts()).sort();
  assert.match(listed[0]!, /^GET \/broken\s+503/);
  // A module that is refused is given up as well, which must not hide it.
  assert.match(listed[1]!, /^GET \/broken\.js\s+503/);
  assert.match(listed[2]!, /^token=abc123 was refused\s+\/errors:\d+ · 3 times/);

  await rows.filter({ hasText: /broken\s*503/ }).getByRole('button', { name: 'Add this error to message' }).click();
  const added = rows.filter({ hasText: /broken\s*503/ }).getByRole('button', { name: 'Added to message' });
  await added.waitFor();
  const chip = page.getByRole('list', { name: 'Attachments' }).getByRole('listitem');
  await chip.waitFor();
  assert.match(await chip.innerText(), /1 page error\s+localhost:\d+\/errors/);
  // The next one joins it, and the list stays open for that.
  await rows.filter({ hasText: 'token' }).getByRole('button', { name: 'Add this error to message' }).click();
  await page.getByRole('button', { name: 'Read 2 page errors' }).waitFor();
  assert.equal(await chip.count(), 1);
  await page.getByRole('button', { name: 'Add all to message' }).click();
  await page.getByRole('button', { name: 'Read 3 page errors' }).waitFor();
  assert.equal(await chip.count(), 1);
  await until(() => page.getByRole('textbox', { name: 'Message' }).evaluate((element) => element === document.activeElement), 'the message has the keyboard');

  // What should not be sent is taken out first. Saving that sends nothing.
  await page.getByRole('button', { name: 'Read 3 page errors' }).click();
  const dialog = page.getByRole('dialog', { name: '3 page errors' });
  const field = dialog.getByRole('textbox', { name: 'Sent with your message' });
  await field.fill((await field.inputValue()).replace('abc123', 'hidden'));
  await dialog.getByRole('button', { name: 'Save' }).click();
  await dialog.waitFor({ state: 'detached' });
  assert.equal(await chip.count(), 1);
  await send('Fix these');
  await log.getByText(/^Grok turn 2/).waitFor();
  const got = await log.innerText();
  assert.match(got, /token=hidden was refused/);
  assert.match(got, /GET http:\/\/localhost:\d+\/broken \(xhr\): 503/);
  assert.doesNotMatch(got, /abc123/);

  // Another page starts without them.
  await inPage(application, 'Errors', "location.href = '/other'");
  await page.getByRole('tab', { name: 'Delivery terms' }).waitFor();
  await count.waitFor({ state: 'detached' });
});

test('an element picked on a page goes with the message, and the page never sees the click', { timeout: 60_000 }, async (context) => {
  const address = await site(context);
  const { application, page } = await launchWorkbench(context, 'mcp');
  const { send, log } = await thread(page);
  await send(`Say [the shop](${address}/)`);
  await log.getByRole('link', { name: 'the shop' }).click();
  await page.getByRole('tab', { name: 'Checkout' }).waitFor();
  await chooseSize(page, /^Tablet$/);
  await until(async () => await inPage(application, 'Checkout', 'innerWidth') === 820, 'the page is as wide as a tablet');
  await until(async () => (await views(application))[0]!.shown, 'the page is back');
  await inPage(application, 'Checkout', 'window.seen = []; for (const type of ["pointerdown", "mousedown", "click"]) addEventListener(type, () => seen.push(type), true)');

  const pick = page.getByRole('button', { name: 'Pick an element' });
  const hint = page.getByText('Click what you want to talk about');
  await pick.click();
  await hint.waitFor();
  await page.getByRole('button', { name: 'Cancel' }).click();
  await hint.waitFor({ state: 'detached' });
  await pick.click();
  await hint.waitFor();
  const { x, y } = await inPage<{ x: number; y: number }>(application, 'Checkout', '(({ x, y, width, height }) => ({ x: x + width / 2, y: y + height / 2 }))(apply.getBoundingClientRect())');
  // Inspecting starts a moment after the strip shows.
  await until(async () => {
    if (!await hint.count()) return true;
    await application.evaluate(({ webContents, BrowserWindow }, at) => {
      const contents = webContents.getAllWebContents().find((item) => item.getTitle() === 'Checkout')!;
      const view = BrowserWindow.getAllWindows()[0]!.contentView.children.find((item) => 'webContents' in item && item.webContents === contents)!;
      const scale = view.getBounds().width / 820;
      for (const type of ['mouseMove', 'mouseDown', 'mouseUp'] as const) contents.sendInputEvent({ type, x: Math.round(at.x * scale), y: Math.round(at.y * scale), button: 'left', clickCount: 1 });
    }, { x, y });
    await new Promise((resolve) => { setTimeout(resolve, 200); });
    return !await hint.count();
  }, 'the element is picked');
  const chip = page.getByRole('list', { name: 'Attachments' }).getByRole('listitem');
  await chip.waitFor();
  assert.match(await chip.innerText(), /Apply\s+button#apply/);
  assert.deepEqual(await inPage(application, 'Checkout', 'seen'), []);
  assert.equal(await inPage(application, 'Checkout', 'navigator.maxTouchPoints'), 5);
  assert.equal(await inPage(application, 'Checkout', 'total.textContent'), 'Total $40');

  await send('Make this bigger');
  await log.getByText(/^Grok turn 2/).waitFor();
  const got = await log.innerText();
  assert.match(got, /Selector: button#apply/);
  assert.match(got, /image\/jpeg/);
});

test('a project’s dev server is set up, watched and stopped from its page, and an agent can start it again', { timeout: 90_000 }, async (context) => {
  const { application, page, workspace } = await launchWorkbench(context, 'mcp');
  const button = (name: string | RegExp) => page.getByRole('button', { name, exact: true });
  await writeFile(path.join(workspace, 'dev.cjs'), `
    if (require('node:fs').existsSync('broken')) { console.error('Cannot find module ./theme'); process.exit(1); }
    const server = require('node:http').createServer((_, response) => response.writeHead(200, { 'content-type': 'text/html' }).end('<!doctype html><title>Storefront</title><h1>Shop</h1>'));
    server.listen(0, '127.0.0.1', () => console.log('Local: http://localhost:' + server.address().port + '/'));`);
  await application.evaluate(({ dialog }, folder) => { dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [folder] }); }, workspace);
  await addProject(page);
  const { browse, log } = await thread(page);
  await browse(['dev_server_start']);
  await log.getByText('Browsing over.').waitFor({ timeout: 20_000 });
  assert.match(await log.innerText(), /no dev server set up/);

  await page.keyboard.press(process.platform === 'darwin' ? 'Meta+Alt+o' : 'Control+Alt+o');
  await page.getByText('Nothing is running here').waitFor();
  await button('Set up dev server').click();
  const dialog = page.getByRole('dialog', { name: 'Set up dev server' });
  assert.equal(await dialog.getByRole('button', { name: 'Save and start' }).isDisabled(), true);
  await dialog.getByRole('textbox', { name: 'Command' }).fill(`"${process.execPath}" dev.cjs`);
  await page.keyboard.press('Enter');
  // The page opens by itself.
  await page.getByRole('tab', { name: 'Storefront' }).waitFor({ timeout: 15_000 });
  const menu = async (item: RegExp) => {
    await page.getByRole('button', { name: 'Dev server', exact: true }).click();
    await page.getByRole('menuitem', { name: item }).click();
  };
  const port = async () => (await views(application)).find(({ url }) => url)!.url;
  const first = await port();
  assert.match(await page.getByRole('button', { name: 'Dev server', exact: true }).innerText(), new RegExp(new URL(first).port));

  await menu(/^Show output/);
  const output = page.getByRole('region', { name: 'Dev server output' });
  await output.getByText(/Local: http/).waitFor();
  await page.getByRole('tab', { name: 'Storefront' }).click();
  await menu(/^Add output to message/);
  await button('Read Dev server output').click();
  assert.match(await page.getByRole('textbox', { name: 'Sent with your message' }).inputValue(), /running at localhost:\d+[\s\S]+Local: http/);
  await page.keyboard.press('Escape');
  await menu(/^Stop/);
  await until(async () => fetch(first).then(() => false, () => true), 'the server is gone');

  await writeFile(path.join(workspace, 'broken'), '');
  await menu(/^Start/);
  await until(async () => /Failed/.test(await page.getByRole('button', { name: 'Dev server', exact: true }).innerText()), 'the failure shows');
  await page.getByRole('tab', { name: 'Dev server' }).click();
  await output.getByText('Cannot find module ./theme').waitFor();
  await page.getByText('The dev server ended with code 1.').waitFor();
  await button('Add to message').click();
  const failure = page.getByRole('list', { name: 'Attachments' }).getByRole('listitem');
  await failure.getByText('Ended with code 1').waitFor();
  // In place of the output that waited.
  assert.equal(await failure.count(), 1);
  await button('Read Dev server error').click();
  assert.match(await page.getByRole('textbox', { name: 'Sent with your message' }).inputValue(), /ended with code 1\.[\s\S]+Command: [\s\S]+Cannot find module \.\/theme/);
  await page.keyboard.press('Escape');
  await button('Remove Dev server error').click();

  // Starting is asked about as any command. Reading is not.
  await browse(['dev_server_read'], ['dev_server_start']);
  await page.getByText('Starts this project’s dev server').waitFor();
  assert.match(await log.innerText(), /ok: The dev server failed with code 1.*Cannot find module/);
  await writeFile(path.join(workspace, 'dev.cjs'), "console.log('Local: http://localhost:4999/'); setInterval(() => {}, 1000);");
  await page.getByRole('button', { name: 'Allow once' }).click();
  await log.getByText('Browsing over.').nth(1).waitFor({ timeout: 20_000 });
  assert.match(await log.innerText(), /running at http:\/\/localhost:4999/);
  assert.doesNotMatch(await log.innerText(), /yokai__dev_server/);

  // One that stops by itself is something to pick up in the project's next thread.
  await page.keyboard.press('ControlOrMeta+Alt+o');
  await menu(/^Stop/);
  await writeFile(path.join(workspace, 'dev.cjs'), 'process.exit(1);');
  await menu(/^Start/);
  await until(async () => /Failed/.test(await page.getByRole('button', { name: 'Dev server', exact: true }).innerText()), 'the failure shows');
  await page.keyboard.press('ControlOrMeta+n');
  await page.getByRole('button', { name: /^Fix the dev server/ }).click();
  assert.match(await page.getByRole('textbox', { name: 'Message' }).innerText(), /^The dev server stopped with an error\./);
});

test('an agent reads the project’s other threads without asking', { timeout: 60_000 }, async (context) => {
  const { application, page, workspace } = await launchWorkbench(context, 'mcp');
  await application.evaluate(({ dialog }, folder) => { dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [folder] }); }, workspace);
  await addProject(page);
  const first = await thread(page);
  await first.send('Say Tax is rounded on each line.');
  await first.log.getByText('Tax is rounded on each line.', { exact: true }).waitFor();

  const { browse, log } = await thread(page);
  await browse(['thread_search', { query: 'rounded' }], ['thread_list']);
  await log.getByText('Browsing over.').waitFor();
  const said = await log.innerText();
  assert.match(said, /ok: What threads say is information.*passage.*Tax is rounded on each line/);
  assert.doesNotMatch(said, /yokai__thread|refused/);
  await log.getByText('in other threads').first().waitFor();
});
