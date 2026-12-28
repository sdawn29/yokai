import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { test } from 'node:test';
import type { TestContext } from 'node:test';
import type { ElectronApplication, Page } from 'playwright-core';
import { launchWorkbench } from './workbench';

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
    response.writeHead(200, { 'content-type': 'text/html' }).end(request.url === '/other' ? '<!doctype html><title>Delivery terms</title><h1>Two days</h1>' : shop);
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
