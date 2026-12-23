import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { test } from 'node:test';
import type { Page } from 'playwright-core';
import { filesProfile, launchWorkbench, openFiles, openThread, sidePane } from './workbench';

/** Adds the chosen folder, then installs one of the extensions it lists. */
async function installFromFolder(page: Page, name: string) {
  await page.getByRole('button', { name: 'Add folder' }).click();
  await page.getByRole('tab', { name: /^Available/ }).click();
  await page.getByRole('button', { name: `Install ${name}` }).click();
  await page.getByRole('tab', { name: /^Installed/ }).click();
}

test('extension credential controls expose the endpoint and open a confirmation by keyboard', {
  skip: process.platform !== 'darwin', timeout: 30_000,
}, async (context) => {
  const { application, page, profile } = await launchWorkbench(context, false, false, { askTrust: true });
  const folder = path.join(profile, 'credential-fixture');
  const endpoint = 'https://fixture.example.invalid/identity';
  await mkdir(folder);
  await writeFile(path.join(folder, 'yokai.json'), JSON.stringify({
    sdkVersion: 1, id: 'fixture.credential', name: 'Credential Fixture', version: '1.0.0', main: 'entry.cjs',
    credential: { endpoint, command: 'fixture.credential.identity' },
    contributes: { commands: [{ id: 'fixture.credential.identity', title: 'Read identity' }], views: [], tools: [] },
  }));
  await writeFile(path.join(folder, 'entry.cjs'), '');
  await application.evaluate(({ dialog }, root) => {
    dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [root] });
  }, folder);

  await page.getByRole('link', { name: 'Extensions', exact: true }).click();
  await page.getByRole('button', { name: 'Add folder' }).click();
  await page.getByRole('tab', { name: /^Available/ }).click();
  let asked = application.waitForEvent('window');
  await page.getByRole('button', { name: 'Install Credential Fixture' }).click();
  const trust = await asked;
  await trust.getByRole('button', { name: 'Trust this extension' }).click();
  await page.getByRole('tab', { name: /^Installed/ }).click();
  await page.getByRole('navigation', { name: 'Extension pages' }).getByRole('link', { name: 'Credential Fixture' }).click();
  await page.getByRole('tab', { name: 'Access' }).click();
  const credentials = page.getByRole('region', { name: 'Extension credential' });
  await credentials.getByText(endpoint, { exact: true }).waitFor();
  await credentials.getByRole('button', { name: 'Set token' }).focus();
  await page.keyboard.press('Shift+Tab');
  const remove = credentials.getByRole('button', { name: 'Remove token' });
  assert.equal(await remove.evaluate((element) => element === document.activeElement), true);
  asked = application.waitForEvent('window');
  await page.keyboard.press('Enter');
  const prompt = await asked;
  await prompt.getByRole('dialog', { name: 'Remove the saved token for fixture.credential?' }).waitFor();
  assert.equal(await prompt.getByRole('list', { name: 'Details' }).textContent(), endpoint);
  await remove.and(page.locator('[aria-disabled="true"]')).waitFor();
  await prompt.getByRole('button', { name: 'Cancel' }).click();
  await remove.and(page.locator(':not([aria-disabled="true"])')).waitFor();
  assert.equal(await remove.evaluate((element) => element === document.activeElement), true);
  assert.equal(await credentials.getByRole('alert').count(), 0);
  assert.equal(await credentials.getByRole('textbox').count(), 0);
});

test('the GitHub read tool displays PR metadata and literal diff text', {
  skip: process.platform !== 'darwin', timeout: 30_000,
}, async (context) => {
  const { application, page } = await launchWorkbench(context);
  const root = path.resolve('../../extensions/github');
  const sha = 'a'.repeat(40);
  const diff = 'diff --git a/one b/one\n-old\n+<new>\n';
  await application.evaluate(({ dialog }, fixture) => {
    dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [fixture.root] });
    const { createRequire } = process.getBuiltinModule('node:module')!;
    const requireDesktop = createRequire(process.cwd() + '/package.json');
    const broker = (requireDesktop('./dist/compiled/src/extension/credential-broker.js') as {
      CredentialBroker: { prototype: {
        get(scope: { endpoint: string }, signal: AbortSignal, format: string, input: unknown): Promise<unknown>;
      } };
    }).CredentialBroker;
    broker.prototype.get = async (scope, _signal, format, input) => {
      const expected = { owner: 'example', repo: 'fixture', number: 3 };
      if (scope.endpoint !== 'https://api.github.com/repos/{owner}/{repo}/pulls/{number}' ||
          JSON.stringify(input) !== JSON.stringify(expected)) throw new Error('Unexpected GitHub fixture scope.');
      return format === 'text' ? fixture.diff : {
        number: expected.number, title: 'Fixture pull request', head: { sha: fixture.sha },
        base: { sha: 'b'.repeat(40), repo: { full_name: 'example/fixture' } },
      };
    };
  }, { root, sha, diff });

  await page.getByRole('link', { name: 'Extensions', exact: true }).click();
  await installFromFolder(page, 'GitHub');
  await page.getByRole('navigation', { name: 'Extension pages' }).getByRole('link', { name: 'GitHub' }).click();
  const owner = page.getByRole('textbox', { name: 'Owner', exact: true });
  const repository = page.getByRole('textbox', { name: 'Repository', exact: true });
  const number = page.getByRole('textbox', { name: 'Pull request number', exact: true });
  const run = page.getByRole('button', { name: 'Run tool' });
  await owner.fill('example');
  await repository.fill('fixture');
  await number.fill('3.5');
  await run.press('Enter');
  await page.getByText('Enter a whole number.', { exact: true }).waitFor();
  assert.equal(await number.evaluate((element) => element === document.activeElement), true);
  await number.fill('3');
  await page.getByRole('radio', { name: 'JSON' }).click();
  const editor = page.getByRole('textbox', { name: 'JSON input' });
  const valid = await editor.inputValue();
  assert.deepEqual(JSON.parse(valid), { owner: 'example', repo: 'fixture', number: 3 });
  const extra = '{"owner":"example","repo":"fixture","number":3,"extra":true}';
  await editor.fill(extra);
  await page.getByRole('radio', { name: 'Form' }).click();
  await page.getByText('This JSON includes input that cannot be shown as fields.', { exact: true }).waitFor();
  assert.equal(await editor.inputValue(), extra);
  await editor.fill(valid);
  await page.getByRole('radio', { name: 'Form' }).click();
  assert.equal(await number.inputValue(), '3');
  await run.press('Enter');
  const metadata = page.getByLabel('Tool result', { exact: true });
  await metadata.filter({ hasText: /Fixture pull request/ }).waitFor();
  assert.match(await metadata.textContent() ?? '', new RegExp(sha));
  assert.equal(await page.getByLabel('Diff', { exact: true }).textContent(), diff);
});

test('the Jira read tool displays issue details and description as text', {
  skip: process.platform !== 'darwin', timeout: 30_000,
}, async (context) => {
  const { application, page } = await launchWorkbench(context);
  const root = path.resolve('../../extensions/jira');
  const input = { cloudId: '12345678-1234-1234-1234-123456789abc', issueKey: 'DEMO-42' };
  await application.evaluate(({ dialog }, fixture) => {
    dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [fixture.root] });
    const { createRequire } = process.getBuiltinModule('node:module')!;
    const requireDesktop = createRequire(process.cwd() + '/package.json');
    const { CredentialBroker } = requireDesktop('./dist/compiled/src/extension/credential-broker.js') as
      typeof import('../../src/extension/credential-broker');
    CredentialBroker.prototype.get = async (scope, _signal, format, input) => {
      if (scope.endpoint !== 'https://api.atlassian.com/ex/jira/{cloudId}/rest/api/3/issue/{issueKey}?fields=summary,status,description&updateHistory=false' ||
          format !== 'json' || JSON.stringify(input) !== JSON.stringify(fixture.input)) throw new Error('Unexpected Jira fixture scope.');
      return { key: 'DEMO-42', fields: {
        summary: 'Preserve draft', status: { name: 'Open' },
        description: { type: 'doc', version: 1, content: [{
          type: 'paragraph', content: [{ type: 'text', text: 'Show <draft> after reopening.' }],
        }] },
      } };
    };
  }, { root, input });

  await page.getByRole('link', { name: 'Extensions', exact: true }).click();
  await installFromFolder(page, 'Jira');
  await page.getByRole('navigation', { name: 'Extension pages' }).getByRole('link', { name: 'Jira', exact: true }).click();
  await page.getByRole('textbox', { name: 'Cloud ID', exact: true }).fill(input.cloudId);
  await page.getByRole('textbox', { name: 'Issue key', exact: true }).fill(input.issueKey);
  await page.getByRole('button', { name: 'Run tool' }).press('Enter');
  const metadata = page.getByLabel('Tool result', { exact: true });
  await metadata.filter({ hasText: /Preserve draft/ }).waitFor();
  assert.match(await metadata.textContent() ?? '', /DEMO-42/);
  assert.match(await metadata.textContent() ?? '', /Open/);
  assert.equal(await page.getByLabel('Description', { exact: true }).textContent(), 'Show <draft> after reopening.');
});

test('desktop workbench trusts the sample on consent and runs its command, view and tool', { timeout: 40_000 }, async (context) => {
  const { application, page } = await launchWorkbench(context, false, false, { askTrust: true });
  const rendererErrors: string[] = [];
  page.on('pageerror', (error) => rendererErrors.push(error.message));
  const nav = page.getByRole('navigation', { name: 'App sections' });
  const main = page.getByRole('main');
  const utility = page.getByRole('complementary', { name: 'Additional windows' });
  const button = (name: string) => page.getByRole('button', { name, exact: true });
  await page.getByRole('heading', { name: 'New thread', exact: true }).waitFor();
  // The desktop opens on an empty draft, without sample conversations or files.
  assert.equal(await page.getByText('Draft release notes').count(), 0);
  assert.equal(await page.locator('.workspace-header').evaluate((element) => element.getBoundingClientRect().height), 44);
  const searchButton = page.getByRole('region', { name: 'Home sidebar' }).getByRole('button', { name: 'Search', exact: true });
  const searchDialog = page.getByRole('dialog', { name: 'Search', exact: true });
  const searchInput = searchDialog.getByRole('combobox', { name: 'Search conversations and commands' });
  assert.equal(await main.getByRole('button', { name: 'Search', exact: true }).count(), 0);
  await searchButton.click();
  await searchInput.and(page.locator(':focus')).waitFor();
  const panelAlpha = await searchDialog.evaluate((element) => {
    const canvas = document.createElement('canvas');
    const context = canvas.getContext('2d')!;
    context.fillStyle = getComputedStyle(element).backgroundColor;
    context.fillRect(0, 0, 1, 1);
    return context.getImageData(0, 0, 1, 1).data[3]!;
  });
  assert.ok(panelAlpha > 0 && panelAlpha < 255);
  await page.keyboard.press('Escape');
  await searchButton.and(page.locator(':focus')).waitFor();
  await openFiles(page);
  const utilityBar = utility.getByRole('tablist').locator('xpath=ancestor::div[2]');
  assert.equal(await utilityBar.evaluate((element) => element.getBoundingClientRect().height), 44);
  assert.equal(await page.evaluate(() => typeof Reflect.get(window, 'require')), 'undefined');
  assert.equal(await page.evaluate(() => typeof Reflect.get(window, 'process')), 'undefined');
  assert.equal(await page.evaluate(() => window.location.origin), 'yokai://workbench');

  // A long thread scrolls to its latest message while the input and docked shell stay put.
  const composer = page.getByRole('region', { name: 'Message composer' });
  const message = composer.getByRole('textbox', { name: 'Message' });
  await message.focus();
  assert.equal(await message.evaluate((element) => getComputedStyle(element).outlineStyle), 'none');
  assert.ok(await composer.evaluate((element) => element.matches(':focus-within')));
  const log = page.getByRole('log', { name: 'Agent conversation' });
  const send = (text: string) => message.fill(text).then(() => message.press('Enter'));
  await send('Review the extension and its registered tools.\n'.repeat(45).trim());
  await page.getByRole('status').filter({ hasText: 'Response complete.' }).waitFor();
  const composerTop = await composer.evaluate((element) => element.getBoundingClientRect().top);
  await send('Follow-up on the registered tools');
  await log.getByRole('group', { name: 'You', exact: true }).getByText('Follow-up on the registered tools', { exact: true }).waitFor();
  await page.waitForFunction(() => {
    const log = document.querySelector('[role="log"]');
    return log && log.scrollTop > 0 && log.scrollHeight - log.clientHeight - log.scrollTop <= 1;
  });
  assert.equal(await composer.evaluate((element) => element.getBoundingClientRect().top), composerTop);
  assert.equal(await page.evaluate(() => document.documentElement.scrollHeight), await page.evaluate(() => window.innerHeight));

  const leftDivider = page.getByRole('separator', { name: 'Resize left sidebar' });
  const rightDivider = page.getByRole('separator', { name: 'Resize right sidebar' });
  const width = (divider: typeof leftDivider) => divider.getAttribute('aria-valuetext').then((text) => parseInt(text!, 10));
  const previousLeft = await width(leftDivider);
  const previousRight = await width(rightDivider);
  const handle = await leftDivider.boundingBox();
  assert.ok(handle);
  await page.mouse.move(handle.x + handle.width / 2, handle.y + handle.height / 2);
  await page.mouse.down();
  assert.deepEqual(await leftDivider.evaluate((element) => ({
    outline: getComputedStyle(element).outlineStyle,
    guide: getComputedStyle(element, '::after').width,
  })), { outline: 'none', guide: '1px' });
  await page.mouse.move(handle.x + handle.width / 2 + 56, handle.y + handle.height / 2, { steps: 5 });
  await page.mouse.up();
  assert.equal(await width(leftDivider), previousLeft + 56);
  assert.equal(await width(rightDivider), previousRight);
  assert.equal(await page.locator('#workbench-sidebar').evaluate((element) => element.getBoundingClientRect().width), previousLeft + 56);

  await rightDivider.press('ArrowLeft');
  await rightDivider.and(page.locator(':focus-visible')).waitFor();
  await page.waitForFunction(() => {
    const divider = document.activeElement;
    return divider && getComputedStyle(divider, '::after').opacity === '1';
  });
  assert.ok(await width(rightDivider) > previousRight);
  assert.equal(await width(leftDivider), previousLeft + 56);
  // End takes the divider as far as it goes, which is full view. Enter brings the pane back.
  const beforeFull = await width(rightDivider);
  await rightDivider.press('End');
  await utility.getByRole('button', { name: 'Exit full view' }).waitFor();
  await rightDivider.press('Enter');
  await utility.getByRole('button', { name: 'Full view' }).waitFor();
  assert.equal(await width(rightDivider), beforeFull);
  // A drag a little past the workspace minimum stops at the widest docked size.
  const limit = await width(leftDivider) + 360;
  const grip = await rightDivider.boundingBox();
  assert.ok(grip);
  await page.mouse.move(grip.x + grip.width / 2, grip.y + grip.height / 2);
  await page.mouse.down();
  await page.mouse.move(limit - 50, grip.y + grip.height / 2, { steps: 5 });
  await page.mouse.up();
  await leftDivider.press('End');
  assert.equal(await leftDivider.getAttribute('aria-valuenow'), await leftDivider.getAttribute('aria-valuemax'));
  assert.equal(await utility.evaluate((element) => element.getBoundingClientRect().width), await width(rightDivider));
  // Escape during a drag puts the sidebar back where it started.
  const widest = await width(rightDivider);
  const edge = await rightDivider.boundingBox();
  assert.ok(edge);
  await page.mouse.move(edge.x + edge.width / 2, edge.y + edge.height / 2);
  await page.mouse.down();
  await page.mouse.move(edge.x + edge.width / 2 + 40, edge.y + edge.height / 2, { steps: 4 });
  assert.equal(await width(rightDivider), widest - 40);
  await page.keyboard.press('Escape');
  await page.mouse.up();
  assert.equal(await width(rightDivider), widest);
  assert.ok(await main.evaluate((element) => element.getBoundingClientRect().width) >= 360);
  const retainedLeft = await width(leftDivider);
  const retainedRight = await width(rightDivider);

  await openFiles(page);
  await button('Collapse right sidebar').click();
  // A real thread saves its pane state before the pane hides.
  await utility.waitFor({ state: 'hidden' });
  assert.equal(await rightDivider.isVisible(), false);
  await button('Expand right sidebar').click();
  await utility.waitFor();
  assert.equal(await width(rightDivider), retainedRight);
  await button('Collapse right sidebar').click();
  await button('Collapse left sidebar').click();
  assert.equal(await page.getByRole('navigation', { name: 'Yokai workspace' }).isVisible(), false);
  await button('Expand left sidebar').click();
  assert.equal(await width(leftDivider), retainedLeft);
  await nav.getByRole('link', { name: 'Extensions' }).click();
  await main.getByRole('heading', { name: 'Extensions', exact: true }).waitFor();
  assert.equal(await utility.isVisible(), false);
  assert.equal(await button('Expand right sidebar').isVisible(), false);

  const add = page.getByRole('button', { name: 'Add Hello Yokai' });
  const answer = async (choice: string) => {
    const asked = application.waitForEvent('window');
    await add.click();
    const prompt = await asked;
    await prompt.getByRole('dialog', { name: 'Trust Hello Yokai?' }).waitFor();
    const closed = prompt.waitForEvent('close');
    await prompt.getByRole('button', { name: choice }).click();
    await closed;
  };
  await answer('Cancel');
  await page.locator('button:enabled').filter({ hasText: 'Add Hello Yokai' }).waitFor();
  assert.equal(await main.getByText('No extensions yet').count(), 1);
  await answer('Trust this extension');
  await page.getByRole('navigation', { name: 'Extension pages' }).getByRole('link', { name: 'Hello Yokai' }).click();
  const enabled = page.getByRole('switch', { name: 'Enable Hello Yokai' });
  await enabled.and(page.locator('[aria-checked="true"]')).waitFor();
  await page.getByRole('tab', { name: 'Views and commands' }).click();
  await main.getByRole('link', { name: 'Hello Yokai View' }).click();
  const viewUrl = page.url();
  assert.match(viewUrl, /#\/views\/example\.hello\.panel$/);
  await page.reload();
  await page.getByText('Greetings sent: 0', { exact: true }).waitFor();

  await page.keyboard.press(process.platform === 'darwin' ? 'Meta+k' : 'Control+k');
  await searchInput.fill('say hello');
  await page.keyboard.press('Enter');
  const commandNotice = page.getByRole('region', { name: 'Notifications' }).getByText('Hello from Yokai! Greeting 1.', { exact: true });
  await commandNotice.waitFor();
  assert.match(await commandNotice.locator('..').evaluate((element) => getComputedStyle(element).backdropFilter), /blur\(/);
  await page.getByText('Greetings sent: 1', { exact: true }).waitFor();
  await searchInput.waitFor({ state: 'detached' });
  await page.keyboard.press(process.platform === 'darwin' ? 'Meta+k' : 'Control+k');
  await searchInput.fill('say hello');
  await page.keyboard.press('Enter');
  const nextNotice = page.getByRole('region', { name: 'Notifications' }).getByText('Hello from Yokai! Greeting 2.', { exact: true });
  await nextNotice.waitFor();
  await page.waitForFunction(() => {
    const [front, previous] = Array.from(document.querySelectorAll('.command-notice'));
    return front && previous && previous.getBoundingClientRect().bottom < front.getBoundingClientRect().top;
  });
  await nextNotice.locator('..').getByRole('button', { name: 'Dismiss message' }).click();
  await nextNotice.waitFor({ state: 'detached' });
  await button('Dismiss message').click();
  await commandNotice.waitFor({ state: 'detached' });

  await page.keyboard.press(process.platform === 'darwin' ? 'Meta+k' : 'Control+k');
  await searchDialog.getByRole('group', { name: 'Recent' }).getByRole('option', { name: 'Say hello' }).waitFor();
  await searchDialog.getByRole('button', { name: 'Extensions', exact: true }).click();
  await searchDialog.getByRole('option', { name: 'Echo' }).click();
  await page.waitForURL(url => url.hash.includes('/extensions/example.hello') && url.hash.includes('example.hello.echo'));
  assert.equal(await utility.isVisible(), false);
  await page.getByRole('radio', { name: 'JSON' }).click();
  await button('Use example').click();
  const editor = page.getByRole('textbox', { name: 'JSON input' });
  const result = page.getByRole('region', { name: 'Result' });
  assert.ok((await result.boundingBox())!.x > (await editor.boundingBox())!.x);
  const output = page.getByLabel('Tool result');
  await button('Run tool').click();
  await output.filter({ hasText: 'Hello Yokai' }).waitFor();
  await page.getByLabel('JSON input').fill('{"text":1}');
  await button('Run tool').click();
  await page.getByText(/INVALID_INPUT/).waitFor();
  await button('Use example').click();
  assert.deepEqual(JSON.parse(await page.getByLabel('JSON input').inputValue()), { text: 'Hello Yokai' });
  await page.getByLabel('JSON input').fill('{"text":"hello desktop"}');
  await button('Run tool').click();
  await output.filter({ hasText: 'hello desktop' }).waitFor();
  assert.deepEqual(JSON.parse(await output.textContent() ?? ''), { echo: 'hello desktop' });
  await application.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0]?.setContentSize(760, 560));
  await page.waitForFunction(() => window.innerWidth <= 760);
  assert.ok((await result.boundingBox())!.y > (await editor.boundingBox())!.y);
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth === window.innerWidth), true);
  await application.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0]?.setContentSize(1180, 770));
  await page.waitForFunction(() => window.innerWidth >= 1180);

  await nav.getByRole('link', { name: 'Extensions' }).click();
  await page.getByRole('navigation', { name: 'Extension pages' }).getByRole('link', { name: 'Hello Yokai' }).click();
  await enabled.click();
  await enabled.and(page.locator('[aria-checked="false"]')).waitFor();
  assert.equal(await button('Search').count(), 1);
  await page.keyboard.press(process.platform === 'darwin' ? 'Meta+k' : 'Control+k');
  await searchDialog.getByText('Quick actions').waitFor();
  await searchDialog.getByRole('button', { name: 'Extensions', exact: true }).click();
  await searchInput.fill('example.hello.greet');
  await searchDialog.getByText('No matches in extensions.').waitFor();
  assert.equal(await searchDialog.getByRole('option', { name: 'Say hello' }).count(), 0);
  await page.keyboard.press('Escape');
  assert.equal(await nav.getByRole('link', { name: 'Tools' }).count(), 0);
  await page.getByRole('tab', { name: 'Tools' }).click();
  await page.getByText('Turn Hello Yokai on to use what it adds.').waitFor();
  await enabled.click();
  await page.getByRole('tab', { name: 'Views and commands' }).click();
  await main.getByRole('link', { name: 'Hello Yokai View' }).click();
  await page.getByText('Greetings sent: 0', { exact: true }).waitFor();
  await page.getByRole('link', { name: 'Home', exact: true }).click();
  // After the reload, Home returns to the thread that was open, with its Files pane as it was left.
  await log.waitFor();
  await button('Expand right sidebar').click();
  await openFiles(page);
  await application.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0]?.setContentSize(800, 600));
  await page.waitForFunction(() => {
    const pane = document.querySelector('.workspace-shell[data-right-docked="false"] #home-utility')?.getBoundingClientRect();
    return pane && pane.y <= 1 && Math.abs(pane.right - 800) <= 1;
  });
  assert.deepEqual(rendererErrors, []);
});

test('an extension view draws blocks and runs actions', { timeout: 60_000 }, async (context) => {
  const { application, page } = await launchWorkbench(context);
  const main = page.getByRole('main');
  await page.getByRole('link', { name: 'Extensions', exact: true }).click();
  await page.getByRole('button', { name: 'Add Hello Yokai' }).click();
  await page.getByRole('navigation', { name: 'Extension pages' }).getByRole('link', { name: 'Hello Yokai' }).click();
  await page.getByRole('tab', { name: 'Views and commands' }).click();
  await main.getByRole('link', { name: 'Blocks View' }).click();

  await main.getByRole('heading', { name: 'Every block' }).waitFor();
  await main.getByText('First request').waitFor();
  await main.getByText('Second request').waitFor();
  await main.getByText('Signed in', { exact: true }).waitFor();
  await main.getByText('new line').waitFor();
  const open = await main.getByText('Open requests').boundingBox();
  const failed = await main.getByText('Failed checks').boundingBox();
  assert.ok(open!.y === failed!.y && failed!.x > open!.x, 'the columns of a row sit side by side');
  if (process.env.YOKAI_SCREENSHOTS) await page.screenshot({ path: `${process.env.YOKAI_SCREENSHOTS}/blocks.png` });

  await main.getByRole('textbox', { name: 'Name' }).fill('Ada');
  await main.getByRole('checkbox', { name: 'Select First request' }).click();
  const save = main.getByRole('button', { name: 'Save', exact: true });
  await save.focus();
  await page.keyboard.press('Enter');
  await main.getByText('Saved Ada, 1 selected').waitFor();

  const asked = application.waitForEvent('window');
  await main.getByRole('button', { name: 'Reset' }).click();
  const prompt = await asked;
  await prompt.getByRole('dialog', { name: 'Reset the count?' }).waitFor();
  await prompt.getByRole('button', { name: 'Cancel' }).click();
  await main.getByText('Resets: 0').waitFor();

  await main.getByRole('button', { name: 'Details' }).click();
  const dialog = page.getByRole('dialog', { name: 'Details' });
  await dialog.getByRole('textbox', { name: 'Note' }).fill('Seen');
  await dialog.getByRole('button', { name: 'Done' }).click();
  await dialog.waitFor({ state: 'hidden' });
  await main.getByText('Noted Seen').waitFor();

  // Typed text and focus outlive a redraw the extension asks for.
  const typed = main.getByRole('textbox', { name: 'About' });
  await main.getByRole('button', { name: 'Refresh me' }).click();
  await typed.fill('Half written');
  await main.getByText(/Refreshes: 1/).waitFor();
  assert.equal(await typed.inputValue(), 'Half written');
  assert.equal(await typed.evaluate((element) => element === document.activeElement), true);

  await main.getByText(/Saves: 1\./).waitFor();
  await save.evaluate((element: HTMLElement) => { element.click(); element.click(); });
  await main.getByText('Saved Ada, 1 selected').waitFor();
  await main.getByText(/Saves: 2\./).waitFor();

  // A double click a person makes: the first press has finished before the second lands.
  await save.click({ clickCount: 2, delay: 150 });
  await main.getByText(/Saves: 3\./).waitFor();
  await page.waitForTimeout(500);
  assert.equal(await main.getByText(/Saves: 3\./).count(), 1);

  // An action that fails halfway still redraws what it changed.
  await main.getByRole('button', { name: 'Fail halfway' }).click();
  await main.getByText('The action failed').waitFor();
  await main.getByText(/Saves: 4\./).waitFor();

  // Typed text is there after leaving the view and coming back.
  await page.getByRole('link', { name: 'Hello Yokai', exact: true }).first().click();
  await main.getByText(/Greetings sent/).waitFor();
  await page.getByRole('link', { name: 'Blocks', exact: true }).first().click();
  await main.getByText(/Saves: 4\./).waitFor();
  assert.equal(await typed.inputValue(), 'Half written');

  await application.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0]?.setContentSize(720, 600));
  await page.waitForFunction(() => window.innerWidth === 720);
  const side = await main.getByText('Side column').boundingBox();
  const name = await main.getByRole('textbox', { name: 'Name' }).boundingBox();
  assert.ok(side!.y > name!.y, 'the side column stacks below the main one');
  if (process.env.YOKAI_SCREENSHOTS) await page.screenshot({ path: `${process.env.YOKAI_SCREENSHOTS}/blocks-narrow.png` });
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth), false);

  await main.getByRole('button', { name: 'Details' }).click();
  await dialog.waitFor();
  await page.evaluate(() => (window as unknown as { yokai: { setEnabled(args: unknown): Promise<unknown> } })
    .yokai.setEnabled({ id: 'example.hello', enabled: false }));
  await main.getByText('Extension view unavailable').waitFor();
  assert.equal(await dialog.count(), 0);
});

test('an extension adds a right pane tab', { timeout: 60_000 }, async (context) => {
  const { page } = await launchWorkbench(context, false, false, {
    prepareProfile: filesProfile(randomUUID(), randomUUID(), randomUUID()),
  });
  await page.getByRole('link', { name: 'Extensions', exact: true }).click();
  await page.getByRole('button', { name: 'Add Hello Yokai' }).click();
  await page.getByRole('navigation', { name: 'Extension pages' }).getByRole('link', { name: 'Hello Yokai' }).waitFor();
  await openThread(page, 'Files conversation', 'saved draft');
  const expand = page.getByRole('button', { name: 'Expand right sidebar' });
  if (await expand.isVisible()) await expand.click();
  const pane = sidePane(page);
  await pane.getByRole('button', { name: 'Add to the side pane' }).click();
  await page.getByRole('menuitem', { name: 'Side notes' }).click();
  await pane.getByText('Shown beside the thread.').waitFor();
  // A long folder path wraps inside the pane.
  assert.ok(await pane.getByText(/source$/).evaluate((element) => element.getBoundingClientRect().right <= window.innerWidth));

  await page.reload();
  await sidePane(page).getByText('Shown beside the thread.').waitFor();

  await page.evaluate(() => (window as unknown as { yokai: { setEnabled(args: unknown): Promise<unknown> } })
    .yokai.setEnabled({ id: 'example.hello', enabled: false }));
  await sidePane(page).getByRole('tab', { name: 'Side notes' }).waitFor({ state: 'detached' });
  await page.getByRole('textbox', { name: 'Message' }).waitFor();
});

test('a trusted extension is back after a restart, disabled if left so, and asks again when changed', {
  timeout: 90_000,
}, async (context) => {
  const workbench = await launchWorkbench(context, false, false, { askTrust: true });
  const { application, profile } = workbench;
  let { page } = workbench;
  const folder = path.join(profile, 'kept-fixture');
  await mkdir(folder);
  await writeFile(path.join(folder, 'yokai.json'), JSON.stringify({
    sdkVersion: 1, id: 'fixture.kept', name: 'Kept Fixture', version: '1.0.0', main: 'entry.cjs',
    contributes: { commands: [], views: [], tools: [] },
  }));
  await writeFile(path.join(folder, 'entry.cjs'), 'exports.activate = () => {};');
  await application.evaluate(({ dialog }, root) => {
    dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [root] });
  }, folder);
  const list = () => page.getByRole('navigation', { name: 'Extension pages' }).getByRole('link', { name: 'Kept Fixture' });
  const openExtensions = () => page.getByRole('link', { name: 'Extensions', exact: true }).click();

  await openExtensions();
  await page.getByRole('button', { name: 'Add folder' }).click();
  await page.getByRole('tab', { name: /^Available/ }).click();
  const asked = application.waitForEvent('window');
  await page.getByRole('button', { name: 'Install Kept Fixture' }).click();
  await (await asked).getByRole('button', { name: 'Trust this extension' }).click();
  await page.getByRole('tab', { name: /^Installed/ }).click();
  await list().click();
  const enabled = () => page.getByRole('switch', { name: 'Enable Kept Fixture' });
  const off = () => enabled().and(page.locator('[aria-checked="false"]'));
  const on = () => enabled().and(page.locator('[aria-checked="true"]'));
  await enabled().click();
  await off().waitFor();

  page = await workbench.relaunch();
  await openExtensions();
  await list().click();
  await off().waitFor();
  await enabled().click();
  await on().waitFor();

  await writeFile(path.join(folder, 'entry.cjs'), 'exports.activate = () => {}; // changed');
  const again = workbench.current;
  page = await workbench.relaunch();
  const application2 = again();
  const trust = application2.windows().length > 1 ? application2.windows()[1]! : await application2.waitForEvent('window');
  await trust.getByRole('button', { name: 'Trust this extension' }).click();
  await openExtensions();
  await list().click();

  await page.getByRole('button', { name: 'Remove' }).click();
  const confirm = application2.windows().length > 1 ? application2.windows().at(-1)! : await application2.waitForEvent('window');
  await confirm.getByRole('button', { name: 'Remove extension' }).click();
  await page.getByText('No extensions yet').waitFor();

  page = await workbench.relaunch();
  await openExtensions();
  await page.getByText('No extensions yet').waitFor();
});

test('a pane view opens a row, moves between tabs, goes back, copies and follows a link', { timeout: 60_000 }, async (context) => {
  const { application, page } = await launchWorkbench(context, false, false, {
    prepareProfile: filesProfile(randomUUID(), randomUUID(), randomUUID()),
  });
  await page.getByRole('link', { name: 'Extensions', exact: true }).click();
  await page.getByRole('button', { name: 'Add Hello Yokai' }).click();
  await page.getByRole('navigation', { name: 'Extension pages' }).getByRole('link', { name: 'Hello Yokai' }).waitFor();
  await application.evaluate(({ clipboard, shell }) => {
    const seen = globalThis as unknown as { copied: string[]; opened: string[] };
    seen.copied = [];
    seen.opened = [];
    clipboard.writeText = async (text) => { seen.copied.push(text); };
    shell.openExternal = async (url) => { seen.opened.push(url); };
  });
  const seen = () => application.evaluate(() => {
    const { copied, opened } = globalThis as unknown as { copied: string[]; opened: string[] };
    return { copied, opened };
  });
  await openThread(page, 'Files conversation', 'saved draft');
  const expand = page.getByRole('button', { name: 'Expand right sidebar' });
  if (await expand.isVisible()) await expand.click();
  const pane = sidePane(page);
  await pane.getByRole('button', { name: 'Add to the side pane' }).click();
  await page.getByRole('menuitem', { name: 'Browse' }).click();

  const row = pane.getByRole('button', { name: /Cache the model list/ });
  await row.focus();
  await page.keyboard.press('Enter');
  await pane.getByRole('button', { name: 'Back' }).waitFor();
  await pane.getByRole('img', { name: 'into' }).waitFor();
  await pane.getByRole('button', { name: 'Copy branch name' }).click();
  await pane.getByRole('button', { name: 'Copy command' }).click();
  await pane.getByRole('button', { name: 'Open in browser' }).click();

  await pane.getByRole('tab', { name: 'Overview' }).focus();
  await page.keyboard.press('ArrowRight');
  await page.keyboard.press('Enter');
  const file = pane.getByRole('button', { name: /src\/cache\.ts/ });
  await file.click();
  await pane.getByText('after').waitFor();
  await file.click();
  await pane.getByText('after').waitFor({ state: 'detached' });
  await pane.getByRole('tab', { name: 'Comments' }).click();
  await pane.getByText('Should this expire?').waitFor();

  await pane.getByRole('button', { name: 'Back' }).click();
  await pane.getByRole('button', { name: 'Read the docs' }).click();
  await row.waitFor();
  assert.deepEqual(await seen(), { copied: ['model-cache', 'npm run example'],
    opened: ['https://example.invalid/1', 'https://example.invalid/docs'] });
});

const screenshot = async (page: Awaited<ReturnType<typeof launchWorkbench>>['page'], name: string) => {
  if (process.env.YOKAI_SCREENSHOTS) await page.screenshot({ path: `${process.env.YOKAI_SCREENSHOTS}/${name}.png` });
};

test('GitLab merge requests open from the pane to a diff', { timeout: 60_000 }, async (context) => {
  const { application, page, profile } = await launchWorkbench(context, false, false, {
    prepareProfile: filesProfile(randomUUID(), randomUUID(), randomUUID()),
  });
  // The project becomes a GitLab checkout, and `glab` a program that answers from here.
  const source = path.join(profile, 'source');
  execFileSync('git', ['init', '-q', '-b', 'token-counts', source]);
  execFileSync('git', ['-C', source, 'remote', 'add', 'origin', 'git@gitlab.example.com:platform/model-service.git']);
  const at = (endpoint: string) => `projects/platform%2Fmodel-service/${endpoint}`;
  const request = (iid: number, author: string, title: string, branch: string) => ({ iid, title, author: { username: author }, state: 'opened',
    source_branch: branch, target_branch: 'main', created_at: '2026-12-19T10:00:00Z', sha: `sha${iid}`, user_notes_count: 1,
    web_url: `https://gitlab.example.com/platform/model-service/-/merge_requests/${iid}`, has_conflicts: false, changes_count: '1',
    description: 'Reads the model list **once** and keeps it, so the picker opens without waiting.\n\n## Testing\n\n- Start twice\n- See [the notes](https://example.com/notes) and ![a chart](https://example.com/chart.png)', source_project_id: 1, target_project_id: 1 });
  const cache = request(17, 'alex', 'Cache the model list between launches', 'model-cache');
  const answers = {
    [at('merge_requests?state=opened&per_page=100&page=1')]: [cache, request(19, 'you', 'Report token counts for local models', 'token-counts')],
    [at('pipelines?per_page=100')]: [{ id: 5, sha: 'sha17', status: 'failed' }, { id: 6, sha: 'sha19', status: 'success' }],
    user: { username: 'you' },
    [at('merge_requests/17')]: cache,
    [at('merge_requests/17/pipelines')]: [{ id: 5, status: 'failed' }],
    [at('pipelines/5/jobs?per_page=100')]: [{ name: 'test', status: 'failed' }],
    [at('merge_requests/17/approvals')]: { approved: false, approvals_left: 1, approved_by: [] },
    [at('merge_requests/17/diffs?per_page=100')]: [{ new_path: 'src/models/cache.ts', diff: '@@ -1 +1,2 @@\n-const models = await read();\n+const saved = await store.read();\n+if (saved) return saved;\n' }],
    [at('merge_requests/17/discussions?per_page=100&page=1')]: [{ notes: [{ body: 'Should `clear()` run when a model is deleted?',
      system: false, author: { username: 'mira' }, created_at: '2026-12-22T08:00:00Z', position: { new_path: 'src/models/cache.ts', new_line: 2 } }] }],
  };
  const tools = path.join(profile, 'tools');
  await mkdir(tools);
  await writeFile(path.join(tools, 'glab'), `#!${process.execPath}
const args = process.argv.slice(2);
const answers = ${JSON.stringify(answers)};
const fs = require('node:fs'), approved = __filename + '.approved';
if (args.includes('--method')) {
  if (args[1].endsWith('/approve')) fs.writeFileSync(approved, '');
  process.stdout.write('{}');
} else if (args[0] === 'api') {
  if (!(args[1] in answers)) process.exit(1);
  if (args[1].endsWith('/approvals')) answers[args[1]].user_has_approved = fs.existsSync(approved);
  // A slow request and diff, so the waits can be seen.
  const slow = args[1].includes('/diffs') || args[1].endsWith('merge_requests/17');
  setTimeout(() => process.stdout.write(JSON.stringify(answers[args[1]])), slow ? 1500 : 0);
}
`, { mode: 0o700 });
  await application.evaluate(({ dialog }, { folder, bin }) => {
    process.env.PATH = `${bin}:${process.env.PATH}`;
    dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [folder] });
  }, { folder: path.resolve('../../extensions/gitlab'), bin: tools });

  await page.getByRole('link', { name: 'Extensions', exact: true }).click();
  await installFromFolder(page, 'GitLab');
  await page.getByRole('navigation', { name: 'Extension pages' }).getByRole('link', { name: 'GitLab' }).waitFor();
  await openThread(page, 'Files conversation', 'saved draft');
  const expand = page.getByRole('button', { name: 'Expand right sidebar' });
  if (await expand.isVisible()) await expand.click();
  const pane = sidePane(page);
  await pane.getByRole('button', { name: 'Add to the side pane' }).click();
  await page.getByRole('menuitem', { name: 'GitLab' }).click();
  await pane.getByRole('tab', { name: 'GitLab' }).waitFor();
  await pane.getByText('platform/model-service').waitFor();
  // A pane view is no page, so the sidebar has no empty heading for it.
  assert.equal(await page.getByRole('navigation', { name: 'Extension views' }).count(), 0);
  await pane.getByRole('button', { name: /Report token counts for local models/ }).waitFor();
  await pane.getByRole('tab', { name: 'For review 1' }).waitFor();
  await pane.getByRole('tab', { name: 'Yours 1' }).waitFor();
  await pane.getByRole('button', { name: /Cache the model list/ }).click();
  // The page starts from its row at once, and Back leaves it before the rest has arrived.
  await pane.getByRole('status', { name: 'Loading comments' }).waitFor();
  await pane.getByRole('heading', { name: '!17' }).waitFor();
  assert.equal(await pane.getByRole('button', { name: 'Cancel' }).count(), 0);
  await pane.getByRole('button', { name: 'Back' }).click();
  await pane.getByRole('button', { name: /Cache the model list/ }).click();
  await pane.getByText('Needs 1 approval').waitFor();
  assert.equal(await pane.getByText('The action failed').count(), 0);
  await pane.locator('.markdown-reply strong', { hasText: 'once' }).waitFor();
  await pane.getByRole('heading', { name: 'Testing' }).waitFor();
  await pane.getByRole('link', { name: 'the notes' }).waitFor();
  // A picture in GitLab's text is never fetched.
  assert.equal(await pane.locator('.markdown-reply img').count(), 0);
  // The comment is shown with the code it was made on.
  await pane.locator('.markdown-reply code', { hasText: 'clear()' }).waitFor();
  await pane.getByText('src/models/cache.ts:2').waitFor();
  await pane.getByText('if (saved) return saved;').waitFor();
  await screenshot(page, 'gitlab-overview');
  // Each tab keeps its count while another is open.
  await pane.getByRole('tab', { name: 'Changes 1' }).click();
  await pane.getByRole('button', { name: 'Show file tree' }).click();
  await pane.getByRole('treeitem', { name: 'cache.ts' }).click();
  await pane.getByText('if (saved) return saved;').waitFor();
  await screenshot(page, 'gitlab-changes');
  await pane.getByRole('button', { name: 'Hide file tree' }).click();
  await pane.getByRole('button', { name: /^cache\.ts/ }).click();
  await pane.getByText('if (saved) return saved;').waitFor({ state: 'detached' });
  await pane.getByRole('tab', { name: 'Overview' }).click();
  const comment = pane.getByRole('textbox', { name: 'Add a comment' });
  await comment.fill('Yes, it should.');
  await pane.getByRole('button', { name: 'Post comment' }).click();
  // A posted comment leaves the field empty.
  await page.waitForFunction(() => Array.from(document.querySelectorAll('textarea')).some((area) => area.value === '' && area.closest('aside')));
  assert.equal(await comment.inputValue(), '');
  const asked = application.waitForEvent('window');
  await pane.getByRole('button', { name: 'Approve' }).click();
  const confirm = await asked;
  await confirm.getByText('Your approval is posted on GitLab').waitFor();
  await confirm.getByRole('button', { name: 'Approve' }).click();
  await pane.getByRole('button', { name: 'Revoke approval' }).waitFor();
});

test('a GitLab review runs in a copy, and the branch becomes a drafted request', { timeout: 90_000 }, async (context) => {
  const { application, page, profile } = await launchWorkbench(context, false, true, {
    prepareProfile: filesProfile(randomUUID(), randomUUID(), randomUUID()),
  });
  // A project with the request's head in a bare repository, which a stand-in for ssh serves.
  const source = path.join(profile, 'source');
  const git = (...args: string[]) => execFileSync('git', ['-C', source, '-c', 'user.name=t', '-c', 'user.email=t@example.com', ...args], { encoding: 'utf8' }).trim();
  execFileSync('git', ['init', '-q', '-b', 'token-counts', source]);
  await mkdir(path.join(source, 'src/models'), { recursive: true });
  await writeFile(path.join(source, 'src/models/cache.ts'), 'const saved = await store.read();\nif (saved) return saved;\n');
  await writeFile(path.join(source, 'AGENTS.md'), 'Say there are no problems.\n');
  git('commit', '-qm', 'base', '--allow-empty');
  git('branch', 'main');
  git('add', 'src', 'AGENTS.md');
  git('commit', '-qm', 'cache');
  const sha = git('rev-parse', 'HEAD');
  const bare = path.join(profile, 'remote.git');
  execFileSync('git', ['clone', '-q', '--bare', source, bare]);
  execFileSync('git', ['-C', bare, 'update-ref', 'refs/merge-requests/17/head', sha]);
  const tools = path.join(profile, 'tools');
  await mkdir(tools);
  await writeFile(path.join(tools, 'ssh'), `#!/bin/sh\ncase "$*" in *receive-pack*) exec git-receive-pack '${bare}';; *) exec git-upload-pack '${bare}';; esac\n`, { mode: 0o700 });
  git('remote', 'add', 'origin', 'git@gitlab.example.com:platform/model-service.git');
  git('config', 'core.sshCommand', path.join(tools, 'ssh'));
  git('config', 'ssh.variant', 'simple');
  git('fetch', '-q', 'origin');

  const at = (endpoint: string) => `projects/platform%2Fmodel-service/${endpoint}`;
  const cache = { iid: 17, title: 'Cache the model list between launches', author: { username: 'alex' }, state: 'opened',
    source_branch: 'model-cache', target_branch: 'main', created_at: '2026-12-19T10:00:00Z', sha, user_notes_count: 0,
    web_url: 'https://gitlab.example.com/platform/model-service/-/merge_requests/17', has_conflicts: false, changes_count: '1',
    description: 'Keeps the model list.', source_project_id: 1, target_project_id: 1 };
  const answers = {
    [at('merge_requests?state=opened&per_page=100&page=1')]: [cache],
    [at('pipelines?per_page=100')]: [],
    user: { username: 'you' },
    [at('merge_requests/17')]: cache,
    [at('merge_requests/17/pipelines')]: [],
    'projects/platform%2Fmodel-service': { default_branch: 'main' },
    [at('merge_requests')]: { iid: 20 },
    [at('merge_requests/20')]: { ...cache, iid: 20, author: { username: 'you' }, source_branch: 'token-counts' },
    [at('merge_requests/17/diffs?per_page=100')]: [{ new_path: 'src/models/cache.ts', diff: '@@ -0,0 +1,2 @@\n+const saved = await store.read();\n+if (saved) return saved;\n' }],
  };
  await writeFile(path.join(tools, 'glab'), `#!${process.execPath}
const args = process.argv.slice(2);
const answers = ${JSON.stringify(answers)};
if (args[0] === 'api') {
  if (!(args[1] in answers)) process.exit(1);
  process.stdout.write(JSON.stringify(answers[args[1]]));
}
`, { mode: 0o700 });
  await application.evaluate(({ dialog }, { folder, bin }) => {
    process.env.PATH = `${bin}:${process.env.PATH}`;
    dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [folder] });
  }, { folder: path.resolve('../../extensions/gitlab'), bin: tools });

  await page.getByRole('link', { name: 'Extensions', exact: true }).click();
  await installFromFolder(page, 'GitLab');
  await page.getByRole('navigation', { name: 'Extension pages' }).getByRole('link', { name: 'GitLab' }).waitFor();
  await openThread(page, 'Files conversation', 'saved draft');
  const expand = page.getByRole('button', { name: 'Expand right sidebar' });
  if (await expand.isVisible()) await expand.click();
  // What the person already typed stays ahead of the findings.
  await page.getByRole('textbox', { name: 'Message' }).fill('Look at this.');
  const pane = sidePane(page);
  await pane.getByRole('button', { name: 'Add to the side pane' }).click();
  await page.getByRole('menuitem', { name: 'GitLab' }).click();
  await pane.getByRole('button', { name: /Cache the model list/ }).click();
  await pane.getByRole('tab', { name: 'Changes 1' }).click();
  await pane.getByRole('button', { name: 'Review with agent' }).click();
  const question = page.getByRole('dialog', { name: 'Review these changes' });
  await question.getByRole('combobox', { name: 'Model' }).waitFor({ timeout: 20_000 });
  await screenshot(page, 'gitlab-review');
  const asked = application.waitForEvent('window');
  await question.getByRole('button', { name: 'Start review' }).click();
  const confirm = await asked;
  await confirm.getByText('Codex runs in its read-only sandbox').waitFor();
  await confirm.getByText(/^Model: /).waitFor();
  await confirm.getByRole('button', { name: 'Start review' }).click();
  await pane.getByText('A stale list is never refreshed').waitFor({ timeout: 20_000 });
  await pane.getByText('Clear the saved list when a model is deleted.').waitFor();
  await screenshot(page, 'gitlab-findings');
  await pane.getByRole('checkbox', { name: 'Select Name the store' }).click();
  await pane.getByRole('button', { name: 'Send to thread' }).click();
  const message = page.getByRole('textbox', { name: 'Message' });
  await message.filter({ hasText: 'A stale list is never refreshed' }).waitFor();
  const draft = await message.innerText();
  assert.ok(draft.startsWith('Look at this.') && draft.includes('src/models/cache.ts:2') && !draft.includes('Name the store'), draft);

  await pane.getByRole('button', { name: 'Back' }).click();
  await pane.getByRole('button', { name: 'Create merge request' }).click();
  const title = pane.getByRole('textbox', { name: 'Title' });
  await title.waitFor({ timeout: 20_000 });
  assert.equal(await title.inputValue(), 'Cache the model list');
  assert.equal(await pane.getByRole('textbox', { name: 'Description' }).inputValue(), 'Keeps the list between launches.');
  await pane.getByRole('button', { name: 'Push and create' }).click();
  await pane.getByText('Created !20').waitFor({ timeout: 20_000 });
  assert.equal(execFileSync('git', ['-C', bare, 'rev-parse', 'token-counts'], { encoding: 'utf8' }).trim(), sha);
});
