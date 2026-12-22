import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { chmod, copyFile, mkdir, mkdtemp, readdir, readFile, realpath, rename, rm, stat, writeFile, symlink } from 'node:fs/promises';
import { once } from 'node:events';
import { setTimeout as delay } from 'node:timers/promises';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import type { TestContext } from 'node:test';
import { DatabaseSync } from 'node:sqlite';
import { _electron as electron } from 'playwright-core';
import type { ElectronApplication, Locator, Page } from 'playwright-core';
import { macWindowChrome } from '@yokai/workbench-contract';
import type { DesktopApi } from '@yokai/workbench-contract';
import { claudeCli, codexCli, cursorAcp, grokAcp, lmStudioConfig, ollamaConfig, setupConfig } from '../src/config/constants';

/** Waits for a log to reach its end, which it glides to. */
const reachedEnd = (log: Locator) => log.evaluate((element) => new Promise<void>((resolve) => {
  const check = () => element.scrollHeight - element.clientHeight - element.scrollTop <= 1
    ? resolve() : void requestAnimationFrame(check);
  check();
}));

async function launchWorkbench(context: TestContext, useGrokFixture: boolean | 'mcp' = false, useCodexFixture = false, localModels: {
  ollamaPort?: number; lmStudioPort?: number; settingsMode?: boolean; editableLmStudio?: boolean; editableCodex?: boolean; editableClaude?: boolean; claude?: boolean; cursor?: boolean; askTrust?: boolean; toolsOnly?: boolean; terminal?: boolean; prepareProfile?: (profile: string) => Promise<void>;
} = {},
) {
  const { ollamaPort, lmStudioPort, settingsMode, prepareProfile } = localModels;
  const profile = await realpath(await mkdtemp(path.join(tmpdir(), 'yokai-desktop-')));
  const workspace = path.join(profile, 'workspace');
  const fixtures = [
    { config: grokAcp, provider: 'grok', enabled: useGrokFixture },
    { config: codexCli, provider: 'codex', enabled: useCodexFixture },
  ];
  const executables: Record<string, string> = {};
  if (localModels.claude || localModels.cursor || fixtures.some(({ enabled }) => enabled)) await mkdir(workspace);
  for (const { config, provider, enabled } of fixtures) {
    const name = provider === 'grok' && useGrokFixture === 'mcp' ? 'grok-mcp' : provider;
    const executable = path.join(profile, `${name}-fixture.mjs`);
    executables[config.executableEnv] = executable;
    if (enabled) {
      await copyFile(path.resolve(provider === 'codex' ? 'test/fixtures/codex-server.mjs' : 'test/fixtures/grok-acp.mjs'), executable);
      await chmod(executable, 0o700);
      // The fake Codex expects the folders these tests work in to be trusted.
      if (provider === 'codex') await writeFile(path.join(profile, '.trusted'), '');
    }
  }
  if (localModels.claude) {
    const claude = path.join(profile, 'claude-fixture.mjs');
    await copyFile(path.resolve('test/fixtures/claude-cli.mjs'), claude);
    await chmod(claude, 0o700);
    executables[claudeCli.executableEnv] = claude;
  }
  if (localModels.cursor) {
    const cursor = path.join(profile, 'cursor-fixture.mjs');
    await copyFile(path.resolve('test/fixtures/cursor-acp.mjs'), cursor);
    await chmod(cursor, 0o700);
    executables[cursorAcp.executableEnv] = cursor;
    // Keeps Cursor's own folder, where it saves pictures, inside the test profile.
    executables[cursorAcp.configEnv] = path.join(profile, 'cursor-home');
  }
  const launchEnv: Record<string, string> = {
    ...Object.fromEntries(Object.entries(process.env).filter((entry): entry is [string, string] => entry[1] !== undefined)),
    ...(settingsMode ? { HOME: profile, USERPROFILE: profile } : {}),
    PATH: [path.dirname(process.execPath), process.env.PATH].filter(Boolean).join(path.delimiter),
    ...executables,
    [claudeCli.executableEnv]: executables[claudeCli.executableEnv] ?? path.join(profile, 'unavailable-claude'),
    [cursorAcp.executableEnv]: executables[cursorAcp.executableEnv] ?? path.join(profile, 'unavailable-cursor'),
    [ollamaConfig.modelEnv]: ollamaPort ? 'fixture-model' : '',
    [ollamaConfig.portEnv]: String(ollamaPort ?? ollamaConfig.defaultPort),
    [lmStudioConfig.modelEnv]: lmStudioPort ? 'fixture-lm-studio' : '',
    [lmStudioConfig.portEnv]: String(lmStudioPort ?? lmStudioConfig.defaultPort),
    ANTHROPIC_API_KEY: 'fixture-key-must-not-be-forwarded',
    // No test asks a vendor for its newest version unless it fakes the answer and presses the button.
    [setupConfig.checkEnv]: 'off',
  };
  if (settingsMode) {
    for (const key of [grokAcp.executableEnv, cursorAcp.executableEnv, ollamaConfig.modelEnv, ollamaConfig.portEnv]) delete launchEnv[key];
  }
  if (localModels.editableLmStudio) {
    delete launchEnv[lmStudioConfig.modelEnv];
    delete launchEnv[lmStudioConfig.portEnv];
  }
  if (localModels.editableCodex) delete launchEnv[codexCli.executableEnv];
  if (localModels.editableClaude) delete launchEnv[claudeCli.executableEnv];
  // A plain shell with an empty home, so no startup files or secrets of the person running the tests reach it.
  if (localModels.terminal) Object.assign(launchEnv, { SHELL: '/bin/sh', HOME: profile });
  // Keeps a real npm off PATH, so install tests only ever reach their fake.
  if (localModels.toolsOnly) launchEnv.PATH = [path.join(profile, 'tools'), '/usr/bin', '/bin'].join(path.delimiter);
  await prepareProfile?.(profile);
  // Tests close the app while turns run, and must not raise notifications on the machine running them.
  await mkdir(path.join(profile, 'workbench'), { recursive: true });
  await writeFile(path.join(profile, 'workbench', 'preferences.json'),
    JSON.stringify({ version: 1, preferences: { confirmQuit: false, keepAwake: false, notifyDone: 'never', notifyAsk: 'never' } }));
  const launch = () => electron.launch({
    args: [`--user-data-dir=${profile}`, '.'],
    cwd: process.cwd(),
    env: launchEnv,
    timeout: 15_000,
  }).catch(async (error: unknown) => {
    await rm(profile, { recursive: true, force: true });
    throw error;
  });
  // Most tests are not about trust, so they agree to it. Only a confirmation has these buttons.
  const agreeToTrust = () => {
    if (localModels.askTrust) return;
    application.on('window', (page) => {
      void page.getByRole('button', { name: /^Trust (folders?|for this session)$/ }).click().catch(() => {});
    });
  };
  let application = await launch();
  agreeToTrust();
  context.after(async () => {
    await application.close();
    await rm(profile, { recursive: true, force: true });
  });
  async function currentPage() {
    const page = await application.firstWindow();
    page.setDefaultTimeout(5000);
    return page;
  }
  return { application, page: await currentPage(), workspace, profile, async relaunch() {
    await application.close();
    application = await launch();
    agreeToTrust();
    return currentPage();
  }, current: () => application };
}

/** Waits until a picture has its bytes, so a broken one does not pass. */
async function waitForImage(image: Locator) {
  for (let attempt = 0; attempt < 100; attempt++) {
    if (await image.evaluate((element) => (element as HTMLImageElement).naturalWidth > 0)) return;
    await delay(50);
  }
  assert.fail('The picture did not load');
}

/** Opens a provider's settings page through the Providers list. */
async function openProviderPage(page: Page, provider: string) {
  await page.getByRole('navigation', { name: 'Settings pages' }).getByRole('link', { name: 'Providers' }).click();
  await page.getByRole('main').getByRole('navigation', { name: 'Providers' }).getByRole('link', { name: provider, exact: true }).click();
  await page.getByRole('main').getByRole('heading', { name: provider, exact: true }).waitFor();
}

/** Moves the effort slider to a named level with the keyboard. */
async function chooseEffort(effort: Locator, level: string) {
  await effort.press('Home');
  for (let step = 0; step < 12; step += 1) {
    if ((await effort.getAttribute('aria-valuetext'))?.split(', ')[0] === level) return;
    await effort.press('ArrowRight');
  }
  assert.fail('No effort level ' + level);
}

const sidePane = (page: Page) => page.getByRole('complementary', { name: 'Additional windows' });

/** Opens the Files tab unless the pane already has one. */
async function openFiles(page: Page) {
  const tab = sidePane(page).getByRole('tab').first();
  const row = sidePane(page).getByRole('button', { name: 'Files', exact: true });
  await tab.or(row).first().waitFor();
  if (await row.isVisible()) await row.click();
  await tab.waitFor();
}

test('@ puts a file in the message as a chip, and the sent message opens it', { timeout: 60_000 }, async (context) => {
  const [projectId, sessionId, secondId] = [randomUUID(), randomUUID(), randomUUID()];
  const { page } = await launchWorkbench(context, false, false, { prepareProfile: filesProfile(projectId, sessionId, secondId) });
  await openThread(page, 'Files conversation', 'saved draft');
  const message = page.getByRole('textbox', { name: 'Message' });
  await message.click();
  await message.pressSequentially('Read @dra');
  await page.getByRole('option', { name: /draft\.txt/ }).waitFor();
  await message.press('Enter');
  const chip = message.locator('[title="src/nested/draft.txt"]');
  await chip.waitFor();
  await message.pressSequentially('now');
  assert.match(await message.innerText(), /^Read [^@]*draft\.txt[^@]*now$/);
  // The draft keeps the file as text, so the chip is there again after another thread is read.
  await openThread(page, 'Another conversation', 'Another');
  await openThread(page, 'Files conversation', 'saved draft');
  await chip.waitFor();
  await message.press('Enter');
  const sent = page.getByRole('group', { name: 'You' }).last().getByRole('button', { name: 'draft.txt' });
  await sent.waitFor();
  assert.equal(await message.innerText(), '');
  await sent.click();
  await page.getByText('The last file I opened').first().waitFor();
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
  const { page } = await launchWorkbench(context, false, false, { prepareProfile: async (profile) => {
    await filesProfile(projectId, sessionId, secondId)(profile);
    const file = path.join(profile, 'workbench', 'threads.json');
    const saved = JSON.parse(await readFile(file, 'utf8')) as { sessions: { turns: unknown[] }[] };
    saved.sessions[0]!.turns = [{ id: randomUUID(), prompt: 'Draw the saved draft', response: 'Here it is.', status: 'completed',
      visuals: [{ id: randomUUID(), title: 'Draft map', html }, { id: randomUUID(), title: 'Long page', html: '<div style="height:1200px">tall</div>' }] }];
    await writeFile(file, JSON.stringify(saved));
  } });
  await openThread(page, 'Files conversation', 'saved draft');
  const figure = page.getByRole('figure', { name: 'Draft map' });
  const drawn = figure.frameLocator('iframe');
  await drawn.getByText('script ran').waitFor();
  await drawn.getByText('network refused, app hidden, no bridge').waitFor();
  await page.waitForFunction(() => document.querySelector('figure iframe')!.getBoundingClientRect().height >= 300);
  // A page taller than the cap is cut off, and its button shows the whole page.
  const tall = page.getByRole('figure', { name: 'Long page' });
  await tall.getByRole('button', { name: 'Show full page' }).waitFor();
  assert.ok(await tall.locator('iframe').evaluate((frame) => frame.parentElement!.getBoundingClientRect().height <= 480));
  await tall.getByRole('button', { name: 'Show full page' }).click();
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
  await page.evaluate(() => { const root = document.documentElement; root.dataset.theme = root.dataset.theme === 'light' ? 'dark' : 'light'; });
  for (let tries = 0; tries < 30 && (await ink()) === before; tries++) await delay(100);
  assert.notEqual(await ink(), before);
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
  await figure.getByRole('radio', { name: 'Code' }).click();
  await figure.getByText('script ran', { exact: false }).waitFor();
});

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

async function openThread(page: Page, title: string, query: string) {
  await page.getByRole('button', { name: 'Search', exact: true }).click();
  const search = page.getByRole('dialog', { name: 'Search' });
  await search.getByRole('combobox').fill(query);
  await search.getByRole('option', { name: title }).click();
}

/** Two saved conversations in one project whose folder holds the files the pane tests read. */
function filesProfile(projectId: string, sessionId: string, secondId: string) {
  return async (profile: string) => {
    const root = path.join(profile, 'source');
    await mkdir(path.join(root, 'src', 'nested'), { recursive: true });
    await mkdir(path.join(root, 'notes'));
    await writeFile(path.join(root, 'src', 'nested', 'draft.txt'),
      ['The last file I opened', ...Array.from({ length: 90 }, (_, index) => `Line ${index + 2} ${'content '.repeat(24)}`)].join('\n'));
    await Promise.all(Array.from({ length: 40 }, (_, index) =>
      writeFile(path.join(root, 'src', 'nested', `file-${index + 1}.txt`), 'Another file')));
    await writeFile(path.join(root, 'notes', 'note.txt'), 'Another folder');
    const workbench = path.join(profile, 'workbench');
    await mkdir(workbench);
    await Promise.all([
      writeFile(path.join(workbench, 'projects.json'), JSON.stringify({
        version: 2, projects: [{ id: projectId, name: 'File project', folders: [{ id: randomUUID(), root }] }],
      })),
      writeFile(path.join(workbench, 'threads.json'), JSON.stringify({ version: 2, sessions: [
        { id: sessionId, title: 'Files conversation', provider: 'mock', projectId, turns: [
          { id: randomUUID(), prompt: 'Locate the saved draft', response: 'Here is the draft.', status: 'completed' },
        ] },
        { id: secondId, title: 'Another conversation', provider: 'mock', projectId, turns: [
          { id: randomUUID(), prompt: 'Review the independent workspace', response: 'Workspace opened.', status: 'completed' },
        ] },
      ] })),
    ]);
  };
}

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

test('a reply renders math, diagrams, callouts, pictures, file links and runnable commands', {
  timeout: 60_000, skip: process.platform === 'win32',
}, async (context) => {
  const [projectId, sessionId, secondId] = [randomUUID(), randomUUID(), randomUUID()];
  const response = [
    'Energy is $E = mc^2$ and it costs $5 or $10.', '$$\\sum_{i=1}^n i$$', '> [!WARNING]\n> Mind the gap.',
    '<details><summary>More</summary>\n\nHidden words.\n\n</details>', '<img src="x" onerror="window.pwned=1"><script>window.pwned=2</script>',
    '```mermaid\ngraph TD\n  Start --> Finish\n```', '![a dot](dot.png)', '![far](https://example.com/far.png)',
    'Read [the draft](src/nested/draft.txt:3).', '- [x] shipped', '| a | b |\n|---|---|\n| 1 | 2 |', 'Noted[^1].\n\n[^1]: A footnote.', '```bash\necho ran-$((40+2))\n```',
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
  assert.equal(await reply.locator('li.task-list-item input:checked').count(), 1);
  assert.equal(await reply.locator('table td').count(), 2);
  await reply.getByText('A footnote.').waitFor();
  assert.equal(await reply.locator('.hljs').count(), 1);
  await reply.getByText('it costs $5 or $10.', { exact: false }).waitFor();
  assert.equal(await reply.locator('blockquote[data-alert="warning"]').count(), 1);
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
      response: `Answer ${index}\n\n${'Some words in a paragraph. '.repeat(index % 7 * 8 + 1)}`, status: 'completed' }));
    await writeFile(file, JSON.stringify(saved));
  } });
  await openThread(page, 'Files conversation', 'Question 3');
  const log = page.getByRole('log', { name: 'Agent conversation' });
  await log.getByText('Answer 149', { exact: true }).waitFor();
  await reachedEnd(log);
  assert.ok(await log.getByRole('article').count() < 60);
  await log.evaluate((element) => { element.scrollTop = 0; element.dispatchEvent(new Event('scroll')); });
  await log.getByText('Answer 0', { exact: true }).waitFor();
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

test('Settings saves provider configuration and applies it on restart', { timeout: 40_000 }, async (context) => {
  const server = createServer((request, response) => {
    if (request.url === '/api/tags') return void response.end(JSON.stringify({ models: [] }));
    const chunks: Buffer[] = [];
    request.on('data', (part: Buffer) => chunks.push(part));
    request.on('end', () => {
      const body = JSON.parse(Buffer.concat(chunks).toString()) as { model: string };
      response.statusCode = request.url === '/api/chat' && body.model === 'settings-test' ? 200 : 400;
      response.end(JSON.stringify({ message: { role: 'assistant', content: 'Saved settings reached Ollama.' },
        done: true, done_reason: 'stop' }) + '\n');
    });
  });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  context.after(() => { server.closeAllConnections(); server.close(); });
  const endpoint = server.address();
  assert.ok(endpoint && typeof endpoint !== 'string');
  const { application, page, profile, relaunch } = await launchWorkbench(context, true, false, { settingsMode: true });
  await application.evaluate(({ dialog }, file) => {
    dialog.showOpenDialog = async (first: Electron.BrowserWindow | Electron.OpenDialogOptions, second?: Electron.OpenDialogOptions) => {
      const options = second ?? first as Electron.OpenDialogOptions;
      if (options.title !== 'Choose the Grok Build executable' || !options.properties?.includes('openFile')) throw new Error('Unexpected picker');
      return { canceled: false, filePaths: [file] };
    };
  }, path.join(profile, 'grok-fixture.mjs'));

  await page.getByRole('link', { name: 'Settings', exact: true }).click();
  const nav = page.getByRole('navigation', { name: 'Settings pages' });
  const main = page.getByRole('main');
  await nav.getByRole('link', { name: 'Appearance' }).click();
  await main.getByRole('switch', { name: 'Show Files on Home' }).click();
  await nav.getByRole('link', { name: 'Providers' }).click();
  assert.equal(await nav.getByRole('link', { name: 'Providers' }).getAttribute('aria-current'), 'page');
  assert.equal(await nav.getByRole('link', { name: 'Appearance', exact: true }).getAttribute('aria-current'), null);
  // Agents and local models share one list beside the selected one; the sidebar keeps one Providers entry.
  const allProviders = main.getByRole('navigation', { name: 'Providers' });
  await allProviders.getByRole('link', { name: 'Grok Build', exact: true }).waitFor();
  await allProviders.getByRole('link', { name: 'Ollama', exact: true }).waitFor();
  assert.equal(await nav.getByRole('link').count(), 12);
  await allProviders.getByRole('link', { name: 'Codex', exact: true }).press('Enter');
  await main.getByRole('heading', { name: 'Codex', exact: true }).waitFor();
  assert.equal(await nav.getByRole('link', { name: 'Providers' }).getAttribute('aria-current'), 'true');
  const executable = main.getByRole('region', { name: 'Codex' });
  assert.equal(await executable.getByRole('button', { name: 'Choose Codex executable' }).isDisabled(), true);
  await executable.getByText('Set by the launch environment.').waitFor();
  await application.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0]?.setContentSize(760, 560));
  await page.waitForFunction(() => window.innerWidth === 760);
  assert.equal(await main.evaluate((element) => element.scrollWidth <= element.clientWidth), true);
  await application.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0]?.setContentSize(1180, 770));
  await openProviderPage(page, 'Grok Build');
  await main.getByRole('button', { name: 'Choose Grok Build executable' }).press('Enter');
  await main.getByText(path.join(profile, 'grok-fixture.mjs'), { exact: true }).waitFor();
  assert.equal(await main.getByRole('button', { name: 'Restart Yokai' }).count(), 0);
  const grokSwitch = main.getByRole('switch', { name: 'Enable Grok Build' });
  assert.equal(await grokSwitch.getAttribute('aria-checked'), 'true');
  await grokSwitch.press('Space');
  await grokSwitch.and(page.locator('[aria-checked="false"]:focus')).waitFor();
  await main.getByRole('navigation', { name: 'Providers' }).getByRole('link', { name: 'Grok Build' }).getByText('Off', { exact: true }).waitFor();
  await nav.getByRole('link', { name: 'Providers' }).click();
  assert.equal(await main.getByRole('navigation', { name: 'Providers' }).getByRole('link', { name: 'Codex', exact: true })
    .getByText('Off', { exact: true }).count(), 0);
  await openProviderPage(page, 'LM Studio');
  assert.equal(await main.getByRole('textbox', { name: 'LM Studio model' }).isDisabled(), true);
  await openProviderPage(page, 'Ollama');
  await main.getByRole('textbox', { name: 'Ollama model' }).fill('settings-test');
  await main.getByRole('textbox', { name: 'Ollama port' }).fill('0');
  await main.getByRole('button', { name: 'Save Ollama', exact: true }).click();
  await main.getByRole('alert').filter({ hasText: /port from 1 to 65535/ }).waitFor();
  await main.getByRole('textbox', { name: 'Ollama port' }).fill(String(endpoint.port));
  await main.getByRole('button', { name: 'Save Ollama', exact: true }).click();
  await main.getByText('Ollama settings saved.', { exact: true }).waitFor();
  await page.getByRole('link', { name: 'Home', exact: true }).click();
  await page.getByRole('button', { name: 'Model', exact: true }).click();
  await page.getByRole('tab', { name: 'Ollama', exact: true }).waitFor();
  await page.getByRole('option', { name: /^settings-test\b/ }).waitFor();
  await page.keyboard.press('Escape');

  const restored = await relaunch();
  await restored.getByRole('link', { name: 'Settings', exact: true }).click();
  await restored.getByRole('navigation', { name: 'Settings pages' }).getByRole('link', { name: 'Appearance' }).click();
  assert.equal(await restored.getByRole('switch', { name: 'Show Files on Home' }).getAttribute('aria-checked'), 'false');
  await openProviderPage(restored, 'Grok Build');
  await restored.getByText(path.join(profile, 'grok-fixture.mjs'), { exact: true }).waitFor();
  assert.equal(await restored.getByRole('switch', { name: 'Enable Grok Build' }).getAttribute('aria-checked'), 'false');
  assert.equal(await restored.getByRole('button', { name: 'Restart Yokai' }).count(), 0);
  await restored.getByRole('link', { name: 'Home', exact: true }).click();
  await restored.getByRole('button', { name: 'New thread', exact: true }).click();
  await restored.getByRole('button', { name: 'Model', exact: true }).click();
  const ollamaTab = restored.getByRole('tab', { name: 'Ollama', exact: true });
  await ollamaTab.waitFor();
  assert.equal(await restored.getByRole('tab', { name: 'Grok Build', exact: true }).count(), 0);
  await ollamaTab.click();
  await restored.getByRole('option', { name: /^settings-test\b/ }).click();
  await restored.getByRole('textbox', { name: 'Message' }).fill('Check provider settings');
  await restored.getByRole('button', { name: 'Send message' }).click();
  await restored.getByRole('log', { name: 'Agent conversation' }).getByText('Saved settings reached Ollama.').waitFor();

  await restored.getByRole('link', { name: 'Settings', exact: true }).click();
  await openProviderPage(restored, 'Grok Build');
  const restoredGrokSwitch = restored.getByRole('switch', { name: 'Enable Grok Build' });
  await restoredGrokSwitch.click();
  await restoredGrokSwitch.and(restored.locator('[aria-checked="true"]')).waitFor();
  assert.equal(await restored.getByRole('button', { name: 'Restart Yokai' }).count(), 0);
  await restored.getByRole('link', { name: 'Home', exact: true }).click();
  await restored.getByRole('button', { name: 'New thread', exact: true }).click();
  await restored.getByRole('button', { name: 'Model', exact: true }).click();
  await restored.getByRole('tab', { name: 'Grok Build', exact: true }).waitFor();
  await restored.keyboard.press('Escape');

  await restored.getByRole('link', { name: 'Settings', exact: true }).click();
  await openProviderPage(restored, 'Grok Build');
  await restoredGrokSwitch.click();
  await restoredGrokSwitch.and(restored.locator('[aria-checked="false"]')).waitFor();
  assert.equal(await restored.getByRole('button', { name: 'Restart Yokai' }).count(), 0);
  await restored.getByRole('link', { name: 'Home', exact: true }).click();
  await restored.getByRole('button', { name: 'New thread', exact: true }).click();
  await restored.getByRole('button', { name: 'Model', exact: true }).click();
  await ollamaTab.waitFor();
  assert.equal(await restored.getByRole('tab', { name: 'Grok Build', exact: true }).count(), 0);
  await restored.keyboard.press('Escape');

  await restored.getByRole('link', { name: 'Settings', exact: true }).click();
  await openProviderPage(restored, 'Grok Build');
  await restoredGrokSwitch.click();
  await restoredGrokSwitch.and(restored.locator('[aria-checked="true"]')).waitFor();
  const reenabled = await relaunch();
  await reenabled.getByRole('button', { name: 'New thread', exact: true }).click();
  await reenabled.getByRole('button', { name: 'Model', exact: true }).click();
  await reenabled.getByRole('tab', { name: 'Grok Build', exact: true }).waitFor();
});

test('Local models saves and uses Ollama and LM Studio endpoints immediately', { timeout: 30_000 }, async (context) => {
  async function fixture(provider: 'Ollama' | 'LM Studio', model: string) {
    const server = createServer(async (request, response) => {
      if (request.url !== (provider === 'Ollama' ? '/api/chat' : '/v1/chat/completions')) {
        response.writeHead(404).end();
        return;
      }
      const chunks: Buffer[] = [];
      for await (const chunk of request) chunks.push(chunk);
      const body = JSON.parse(Buffer.concat(chunks).toString()) as { model: string };
      if (body.model !== model) {
        response.writeHead(400).end();
        return;
      }
      const content = `${provider} answered using ${model}.`;
      if (provider === 'Ollama') {
        response.end(JSON.stringify({ message: { role: 'assistant', content }, done: true, done_reason: 'stop' }) + '\n');
      } else {
        response.writeHead(200, { 'Content-Type': 'text/event-stream' });
        response.end('data: ' + JSON.stringify({ choices: [{ index: 0, delta: { content }, finish_reason: 'stop' }] }) + '\n\ndata: [DONE]\n\n');
      }
    });
    server.listen(0, '127.0.0.1');
    await once(server, 'listening');
    context.after(() => { server.closeAllConnections(); server.close(); });
    const address = server.address();
    assert.ok(address && typeof address !== 'string');
    return { provider, model, port: String(address.port) };
  }
  const configurations = await Promise.all([fixture('Ollama', 'updated-ollama'), fixture('LM Studio', 'updated-lmstudio')]);
  const { application, page, relaunch } = await launchWorkbench(context, false, false, { settingsMode: true, editableLmStudio: true });
  const openLocalSettings = async (current: typeof page) => {
    await current.getByRole('link', { name: 'Settings', exact: true }).click();
  };
  const openProvider = async (current: typeof page, provider: string) => {
    await openProviderPage(current, provider);
  };
  await openLocalSettings(page);
  await application.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0]?.setContentSize(760, 620));
  await page.waitForFunction(() => window.innerWidth === 760);
  await openProvider(page, 'Ollama');
  assert.equal(await page.getByRole('main').evaluate((element) => element.scrollWidth <= element.clientWidth), true);

  for (const { provider, model, port } of configurations) {
    await openProvider(page, provider);
    const form = page.getByRole('form', { name: provider, exact: true });
    await form.getByRole('textbox', { name: provider + ' model' }).fill(model);
    await form.getByRole('textbox', { name: provider + ' port' }).fill(port);
    await form.getByRole('button', { name: 'Save ' + provider }).press('Enter');
    await form.getByRole('status').getByText(`${provider} settings saved.`).waitFor();
  }

  await page.getByRole('link', { name: 'Home', exact: true }).click();
  // In a window this narrow the side pane lies over the conversation until it is closed.
  await page.getByRole('button', { name: 'Collapse right sidebar' }).click();
  for (const { provider, model } of configurations) {
    await page.getByRole('button', { name: 'New thread', exact: true }).click();
    await page.getByRole('button', { name: 'Model', exact: true }).click();
    await page.getByRole('tab', { name: provider, exact: true }).click();
    await page.getByRole('option').getByText(model, { exact: true }).click();
    await page.getByRole('textbox', { name: 'Message' }).fill(`Check ${provider}`);
    await page.getByRole('button', { name: 'Send message' }).click();
    await page.getByRole('log').getByText(`${provider} answered using ${model}.`, { exact: true }).waitFor();
  }
  await openLocalSettings(page);
  for (const { provider, port } of configurations) {
    await openProvider(page, provider);
    const form = page.getByRole('form', { name: provider, exact: true });
    const toggle = page.getByRole('switch', { name: 'Enable ' + provider });
    const model = form.getByRole('textbox', { name: provider + ' model' });
    assert.equal(await toggle.getAttribute('aria-checked'), 'true');
    await model.fill('unsaved-model');
    await toggle.press('Space');
    await toggle.and(page.locator('[aria-checked="false"]:focus')).waitFor();
    await page.getByRole('navigation', { name: 'Providers' }).getByRole('link', { name: provider }).getByText('Off', { exact: true }).waitFor();
    assert.equal(await model.inputValue(), 'unsaved-model');
    assert.equal(await form.getByRole('textbox', { name: provider + ' port' }).inputValue(), port);
  }
  await page.getByRole('link', { name: 'Home', exact: true }).click();
  await page.getByRole('button', { name: 'New thread', exact: true }).click();
  const picker = page.getByRole('button', { name: 'Model', exact: true });
  await picker.getByText('Mock agent', { exact: true }).waitFor();
  // Both are off, so neither is listed; the picker still opens, for adding one.
  await picker.click();
  assert.equal(await page.getByRole('tablist', { name: 'Agents' }).getByRole('tab').count(), 1);
  await page.keyboard.press('Escape');

  const restored = await relaunch();
  await openLocalSettings(restored);
  for (const { provider, model, port } of configurations) {
    await openProvider(restored, provider);
    const form = restored.getByRole('form', { name: provider, exact: true });
    const toggle = restored.getByRole('switch', { name: 'Enable ' + provider });
    assert.equal(await toggle.getAttribute('aria-checked'), 'false');
    assert.equal(await form.getByRole('textbox', { name: provider + ' model' }).inputValue(), model);
    assert.equal(await form.getByRole('textbox', { name: provider + ' port' }).inputValue(), port);
    await toggle.press('Space');
    await toggle.and(restored.locator('[aria-checked="true"]')).waitFor();
  }
  await restored.getByRole('link', { name: 'Home', exact: true }).click();
  await restored.getByRole('button', { name: 'New thread', exact: true }).click();
  await restored.getByRole('button', { name: 'Model', exact: true }).click();
  for (const { provider } of configurations) await restored.getByRole('tab', { name: provider, exact: true }).waitFor();
});

test('Settings installs an agent with its vendor script after confirmation and starts using it', { timeout: 30_000 }, async (context) => {
  const { application, page, profile } = await launchWorkbench(context, false, false, {
    settingsMode: true, editableCodex: true, toolsOnly: true,
    async prepareProfile(directory) {
      const tools = path.join(directory, 'tools');
      await mkdir(tools);
      await symlink(process.execPath, path.join(tools, 'node'));
      // Stands in for the download, so the vendor's address is never reached.
      await writeFile(path.join(tools, 'curl'), `#!/bin/sh
cat <<'SCRIPT'
mkdir -p "$HOME/.local/bin"
cp ${JSON.stringify(path.resolve('test/fixtures/codex-server.mjs'))} "$HOME/.local/bin/codex"
chmod +x "$HOME/.local/bin/codex"
SCRIPT
`, { mode: 0o755 });
    },
  });
  await application.evaluate(({ clipboard }) => {
    const state = globalThis as unknown as { copied: string[] };
    state.copied = [];
    clipboard.writeText = async (text: string) => { state.copied.push(text); };
  });
  await page.getByRole('link', { name: 'Settings', exact: true }).click();
  const main = page.getByRole('main');
  await openProviderPage(page, 'Codex');
  const codex = main.getByRole('region', { name: 'Codex' });
  const command = 'curl -fsSL https://chatgpt.com/codex/install.sh | sh';
  await codex.getByRole('button', { name: 'Copy Codex command' }).click();
  await page.getByRole('status').filter({ hasText: 'Copied' }).waitFor({ state: 'attached' });
  assert.deepEqual(await application.evaluate(() => (globalThis as unknown as { copied: string[] }).copied), [command]);
  const install = codex.getByRole('button', { name: 'Install Codex' });
  const ask = async () => {
    const asked = application.waitForEvent('window');
    await install.click();
    const prompt = await asked;
    await prompt.getByRole('dialog', { name: 'Install Codex?' }).waitFor();
    assert.ok((await prompt.getByRole('list', { name: 'Details' }).textContent())?.includes(command));
    return prompt;
  };
  let prompt = await ask();
  let closed = prompt.waitForEvent('close');
  await prompt.getByRole('button', { name: 'Cancel' }).click();
  await closed;
  await page.waitForTimeout(300);
  assert.equal(await install.isVisible(), true);
  await assert.rejects(readFile(path.join(profile, ...codexCli.defaultExecutable)));

  prompt = await ask();
  closed = prompt.waitForEvent('close');
  await prompt.getByRole('button', { name: 'Install', exact: true }).click();
  await closed;
  await install.waitFor({ state: 'detached' });
  await codex.getByRole('switch', { name: 'Enable Codex' }).waitFor();
  const snapshot = await page.evaluate(() => (window as unknown as { yokai: DesktopApi }).yokai.agentSnapshot(undefined));
  assert.equal(snapshot.ok && snapshot.value.codexAvailable, true);
});

test('A provider update shows on the rail and runs after it is confirmed', { timeout: 30_000 }, async (context) => {
  const { application, page, profile } = await launchWorkbench(context, false, false, {
    settingsMode: true, editableClaude: true, toolsOnly: true,
    async prepareProfile(directory) {
      await mkdir(path.join(directory, '.local', 'bin'), { recursive: true });
      await writeFile(path.join(directory, '.local', 'bin', 'claude'), `#!/bin/sh
case "$*" in
  --version) cat "$HOME/version" 2>/dev/null || echo 1.0.0 ;;
  "auth status") echo '{"loggedIn":true}' ;;
  update) echo 2.0.0 > "$HOME/version" ;;
  *) exit 1 ;;
esac
`, { mode: 0o755 });
    },
  });
  await application.evaluate(() => {
    globalThis.fetch = async () => new Response('2.0.0\n');
  });
  await page.getByRole('link', { name: 'Settings', exact: true }).click();
  const main = page.getByRole('main');
  await openProviderPage(page, 'Claude Code');
  await main.getByText('Version 1.0.0', { exact: true }).waitFor();
  const notice = page.getByRole('button', { name: '1 provider update' });
  assert.equal(await notice.count(), 0);
  await main.getByRole('button', { name: 'Check for updates' }).click();
  await notice.click({ timeout: 20_000 });
  const dialog = page.getByRole('dialog', { name: 'Update Claude Code' });
  await dialog.getByText('claude update', { exact: true }).waitFor();
  const asked = application.waitForEvent('window');
  await dialog.getByRole('button', { name: 'Update', exact: true }).click();
  const prompt = await asked;
  await prompt.getByRole('dialog', { name: 'Update Claude Code?' }).waitFor();
  await prompt.getByRole('button', { name: 'Update', exact: true }).click();
  await dialog.getByText('Updated', { exact: true }).waitFor();
  assert.equal((await readFile(path.join(profile, 'version'), 'utf8')).trim(), '2.0.0');
  await dialog.getByRole('button', { name: 'Close' }).click();
  await notice.waitFor({ state: 'detached' });
});

test('choosing and resetting a provider executable refreshes its models without a restart', { timeout: 25_000 }, async (context) => {
  const { application, page, profile } = await launchWorkbench(context, false, false, {
    settingsMode: true,
    async prepareProfile(directory) {
      const defaultExecutable = path.join(directory, ...grokAcp.defaultExecutable);
      await mkdir(path.dirname(defaultExecutable), { recursive: true });
      await copyFile(path.resolve('test/fixtures/grok-acp.mjs'), defaultExecutable);
      await chmod(defaultExecutable, 0o700);
      const fixture = await readFile(defaultExecutable, 'utf8');
      await writeFile(path.join(directory, 'replacement-grok'), fixture.replace("const fastName = 'Fast'", "const fastName = 'Replacement model'"), { mode: 0o700 });
    },
  });
  const replacement = path.join(profile, 'replacement-grok');
  await application.evaluate(({ dialog }, file) => {
    dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [file] });
  }, replacement);

  const settings = page.getByRole('link', { name: 'Settings', exact: true });
  const restart = page.getByRole('button', { name: 'Restart Yokai' });
  const chooseModel = page.getByRole('button', { name: 'Model', exact: true });
  await page.getByRole('button', { name: 'New thread', exact: true }).click();
  await chooseModel.click();
  await page.getByRole('option', { name: 'Fast', exact: true }).waitFor();
  await page.keyboard.press('Escape');

  await settings.click();
  await openProviderPage(page, 'Grok Build');
  await page.getByRole('button', { name: 'Choose Grok Build executable' }).click();
  await page.getByText(replacement, { exact: true }).waitFor();
  assert.equal(await restart.count(), 0);
  await page.getByRole('link', { name: 'Home', exact: true }).click();
  await chooseModel.click();
  await page.getByRole('option', { name: 'Replacement model', exact: true }).waitFor();
  assert.equal(await page.getByRole('option', { name: 'Fast', exact: true }).count(), 0);
  await page.keyboard.press('Escape');

  await settings.click();
  await openProviderPage(page, 'Grok Build');
  await page.getByRole('button', { name: 'Use the default Grok Build executable' }).click();
  await page.getByRole('button', { name: 'Use the default Grok Build executable' }).waitFor({ state: 'detached' });
  assert.equal(await restart.count(), 0);
  await page.getByRole('link', { name: 'Home', exact: true }).click();
  await chooseModel.click();
  await page.getByRole('option', { name: 'Fast', exact: true }).waitFor();
  assert.equal(await page.getByRole('option', { name: 'Replacement model', exact: true }).count(), 0);
});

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
  let asked = application.waitForEvent('window');
  await page.getByRole('button', { name: 'Add folder' }).click();
  const trust = await asked;
  await trust.getByRole('button', { name: 'Trust for this session' }).click();
  await page.getByRole('navigation', { name: 'Extension pages' }).getByRole('link', { name: 'Credential Fixture' }).click();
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
  await page.getByRole('button', { name: 'Add folder' }).click();
  await page.getByRole('navigation', { name: 'Extension pages' }).getByRole('link', { name: 'GitHub' }).click();
  await page.getByRole('link', { name: /Read GitHub pull request/ }).click();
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
      typeof import('../src/extension/credential-broker');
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
  await page.getByRole('button', { name: 'Add folder' }).click();
  await page.getByRole('navigation', { name: 'Extension pages' }).getByRole('link', { name: 'Jira', exact: true }).click();
  await page.getByRole('link', { name: /Read Jira issue/ }).click();
  await page.getByRole('textbox', { name: 'Cloud ID', exact: true }).fill(input.cloudId);
  await page.getByRole('textbox', { name: 'Issue key', exact: true }).fill(input.issueKey);
  await page.getByRole('button', { name: 'Run tool' }).press('Enter');
  const metadata = page.getByLabel('Tool result', { exact: true });
  await metadata.filter({ hasText: /Preserve draft/ }).waitFor();
  assert.match(await metadata.textContent() ?? '', /DEMO-42/);
  assert.match(await metadata.textContent() ?? '', /Open/);
  assert.equal(await page.getByLabel('Description', { exact: true }).textContent(), 'Show <draft> after reopening.');
});

test('interleaved reply keeps text, tool calls and HTML in order after relaunch', { timeout: 45_000 }, async (context) => {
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
  await page.getByRole('link', { name: 'Extensions', exact: true }).click();
  await page.getByRole('button', { name: 'Add Hello Yokai' }).click();
  await page.getByRole('navigation', { name: 'Extension pages' }).getByRole('link', { name: 'Hello Yokai' }).waitFor();
  await page.getByRole('link', { name: 'Home', exact: true }).click();
  await page.getByRole('button', { name: 'New thread', exact: true }).click();
  await page.getByRole('textbox', { name: 'Message' }).fill('Show progress and check what remains.');
  await page.getByRole('button', { name: 'Send message', exact: true }).click();
  for (let i = 0; i < 2; i++) {
    await page.getByLabel('Arguments').getByText('example.hello.echo', { exact: true }).waitFor();
    await page.getByRole('button', { name: 'Allow once' }).click();
    if (!i) await page.frameLocator('iframe[title="Task progress"]').getByText('75%').waitFor();
  }

  async function verify(window: Page, name: string) {
    const log = window.getByRole('log', { name: 'Agent conversation' });
    await log.getByText('One task remains: review the release notes.').waitFor();
    await log.frameLocator('iframe[title="Task progress"]').getByText('75%').waitFor();
    await reachedEnd(log);
    const items = log.locator('.markdown-reply, [data-turn-summary], iframe');
    const rows = await items.evaluateAll((nodes) => nodes.map((node) => ({
      y: node.getBoundingClientRect().top, label: node.matches('button') ? 'tool' : node.getAttribute('title') ?? node.textContent?.trim(),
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

test('native Ollama thread approves Echo, respects denial, and cancels streaming', { timeout: 45_000 }, async (context) => {
  let streamingClosed = false;
  const calls: Record<string, unknown>[][] = [];
  const server = createServer((req, res) => {
    void (async () => {
      if (req.url === '/api/show') {
        res.end(JSON.stringify({ capabilities: ['completion', 'tools'] }));
        return;
      }
      assert.equal(req.url, '/api/chat');
      const body: Buffer[] = [];
      for await (const part of req) body.push(part as Buffer);
      const chat = JSON.parse(Buffer.concat(body).toString()) as {
        model: string;
        messages: Record<string, unknown>[];
        tools: { function: { name: string } }[];
      };
      assert.equal(chat.model, 'fixture-model');
      res.setHeader('Content-Type', 'application/x-ndjson');
      const line = (content: string, done: boolean, toolCalls?: unknown[]) => JSON.stringify({
        message: { role: 'assistant', content, tool_calls: toolCalls }, done, ...(done ? { done_reason: 'stop' } : {}),
      }) + '\n';
      const last = chat.messages.at(-1);
      if (typeof last?.content === 'string' && last.content.startsWith('Generate a short thread title')) {
        assert.equal(chat.messages.length, 1);
        assert.deepEqual(chat.tools, []);
        assert.match(last.content, /Echo was approved/);
        res.end(line('Echo Tool Approval', true));
        return;
      }
      calls.push(chat.messages);
      if (last?.role === 'tool') {
        res.end(line(last.content === '{"echo":"integration"}' ? 'Echo was approved.' : 'Echo was denied.', true));
        return;
      }
      if (last?.content === 'stream until stopped') {
        res.on('close', () => { streamingClosed = true; });
        res.write(line('Partial text', false));
        return;
      }
      if (last?.content === 'test saved context') {
        const retained = chat.messages.some((message) => message.role === 'assistant' && message.content === 'Echo was approved.');
        res.end(line(retained ? 'Previous answer restored.' : 'Missing previous answer.', true));
        return;
      }
      const [echo] = chat.tools;
      assert.ok(echo);
      res.end(line('', true, [{ function: { name: echo.function.name, arguments: { text: 'integration' } } }]));
    })().catch((error: unknown) => res.destroy(error instanceof Error ? error : undefined));
  });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  context.after(() => { server.closeAllConnections(); server.close(); });
  const endpoint = server.address();
  assert.ok(endpoint && typeof endpoint !== 'string');
  const { page, relaunch } = await launchWorkbench(context, false, false, { ollamaPort: endpoint.port });
  await page.getByRole('link', { name: 'Extensions', exact: true }).click();
  await page.getByRole('button', { name: 'Add Hello Yokai' }).click();
  await page.getByRole('navigation', { name: 'Extension pages' }).getByRole('link', { name: 'Hello Yokai' }).waitFor();
  await page.getByRole('link', { name: 'Home', exact: true }).click();
  await page.getByRole('button', { name: 'New thread', exact: true }).click();
  const model = page.getByRole('button', { name: 'Model', exact: true });
  await model.getByText('fixture-model', { exact: true }).waitFor();
  await model.locator('img[src*="ollama"]').evaluate((img: HTMLImageElement) => img.decode());
  await model.click();
  assert.equal(await page.getByRole('tab', { name: 'Ollama', exact: true }).getAttribute('aria-selected'), 'true');
  const search = page.getByRole('combobox', { name: 'Search agents or models' });
  await search.fill('ollama fixture-model');
  await page.getByRole('option').filter({ hasText: 'fixture-model' }).waitFor();
  await search.press('Enter');

  const log = page.getByRole('log', { name: 'Agent conversation' });
  async function send(text: string) {
    await page.getByRole('textbox', { name: 'Message' }).fill(text);
    await page.getByRole('button', { name: 'Send message', exact: true }).click();
  }
  await send('Use Echo');
  await page.getByRole('region', { name: 'Approval required' }).waitFor();
  await page.getByLabel('Arguments').getByText('example.hello.echo', { exact: true }).waitFor();
  assert.equal(calls.length, 1);
  await page.getByRole('button', { name: 'Allow once' }).click();
  await log.getByText('Echo was approved.', { exact: true }).waitFor();
  await page.getByRole('heading', { name: 'Echo Tool Approval', exact: true }).waitFor();
  assert.equal(calls[1]?.at(-1)?.content, '{"echo":"integration"}');

  await send('Try Echo again');
  await page.getByRole('button', { name: 'Deny' }).click();
  await log.getByText('Echo was denied.', { exact: true }).waitFor();
  assert.equal(calls[3]?.at(-1)?.content, 'Tool call denied.');

  await send('stream until stopped');
  await log.getByText('Partial text', { exact: true }).waitFor();
  await page.getByRole('button', { name: 'Stop response' }).click();
  await log.getByText('Response stopped.', { exact: true }).waitFor();
  for (let attempt = 0; attempt < 20 && !streamingClosed; attempt++) {
    await new Promise((resolve) => setTimeout(resolve, 25));
  }
  assert.equal(streamingClosed, true);

  const restored = await relaunch();
  await restored.getByRole('link', { name: 'Echo Tool Approval', exact: true }).click();
  await restored.getByRole('textbox', { name: 'Message' }).fill('test saved context');
  await restored.getByRole('button', { name: 'Send message', exact: true }).click();
  await restored.getByRole('log', { name: 'Agent conversation' }).getByText('Previous answer restored.', { exact: true }).waitFor();
});

test('LM Studio switches from Ollama and returns approved tools to their streamed call IDs', { timeout: 45_000 }, async (context) => {
  const requests: { model: string; messages: Record<string, unknown>[]; tools?: { function: { name: string } }[] }[] = [];
  const server = createServer((req, res) => {
    void (async () => {
      if (req.url === '/api/v1/models') {
        assert.equal(req.method, 'GET');
        res.end(JSON.stringify({ models: [
          { type: 'embedding', key: 'fixture-embed', capabilities: {} },
          { type: 'llm', key: 'publisher/fixture-llm', loaded_instances: [{ id: 'fixture-lm-studio' }],
            capabilities: { trained_for_tool_use: true } },
        ] }));
        return;
      }
      if (req.url === '/api/show') {
        res.end(JSON.stringify({ capabilities: ['completion'] }));
        return;
      }
      const body: Buffer[] = [];
      for await (const part of req) body.push(part as Buffer);
      const chat = JSON.parse(Buffer.concat(body).toString()) as (typeof requests)[number];
      const last = chat.messages.at(-1);
      if (req.url === '/api/chat' && typeof last?.content === 'string' && last.content.startsWith('Generate a short thread title')) {
        assert.equal(chat.model, 'fixture-model');
        assert.deepEqual(chat.tools, []);
        res.end(JSON.stringify({ message: { role: 'assistant', content: '' }, done: true, done_reason: 'stop' }) + '\n');
        return;
      }
      requests.push(chat);
      if (req.url === '/api/chat') {
        assert.equal(chat.model, 'fixture-model');
        assert.deepEqual(chat.tools, []);
        res.end(JSON.stringify({ message: { role: 'assistant', content: 'Ollama first reply.' }, done: true, done_reason: 'stop' }) + '\n');
        return;
      }

      // Every reply starts with what the model is told about Yokai.
      const briefing = chat.messages.shift();
      assert.match(String(briefing?.content), /running in Yokai/);
      assert.equal(req.url, '/v1/chat/completions');
      assert.equal(chat.model, 'fixture-lm-studio');
      res.setHeader('Content-Type', 'text/event-stream');
      const frame = (delta: object, finish: string | null = null) =>
        'data: ' + JSON.stringify({ choices: [{ index: 0, delta, finish_reason: finish }] }) + '\r\n\r\n';
      const finish = 'data: [DONE]\r\n\r\n';
      if (last?.content === 'Check native history') {
        assert.deepEqual(chat.messages.map(({ content }) => content),
          ['Use the Echo tool', 'LM Studio received Echo.', 'Check native history']);
        res.end(frame({ content: 'LM Studio context restored.' }) + frame({}, 'stop') + finish);
        return;
      }
      if (last?.role === 'tool') {
        assert.deepEqual(last, { role: 'tool', content: '{"echo":"LM Studio"}', tool_call_id: 'call_1' });
        assert.deepEqual(chat.messages.at(-2)?.tool_calls, [
          { id: 'call_1', type: 'function', function: { name: 'yokai_tool_1', arguments: '{"text":"LM Studio"}' } },
        ]);
        res.write(frame({ content: 'LM Studio ' }));
        res.end(frame({ content: 'received Echo.' }) + frame({}, 'stop') + finish);
        return;
      }

      const [echo] = chat.tools ?? [];
      assert.ok(echo);
      assert.equal(chat.messages.length, 1);
      const fragment = frame({ tool_calls: [{ index: 0, id: 'call_1', type: 'function',
        function: { name: echo.function.name.slice(0, 6), arguments: '{"text":' },
      }] });
      res.write(': keepalive\r\n\r\n' + fragment.slice(0, 19));
      await new Promise((resolve) => setTimeout(resolve, 10));
      res.end(fragment.slice(19) + frame({ tool_calls: [{ index: 0, function: { name: echo.function.name.slice(6),
        arguments: '"LM Studio"}' } }] }) + frame({}, 'tool_calls') + finish);
    })().catch((error: unknown) => res.destroy(error instanceof Error ? error : undefined));
  });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  context.after(() => { server.closeAllConnections(); server.close(); });
  const endpoint = server.address();
  assert.ok(endpoint && typeof endpoint !== 'string');
  const { page, relaunch } = await launchWorkbench(context, false, false,
    { ollamaPort: endpoint.port, lmStudioPort: endpoint.port });
  await page.getByRole('link', { name: 'Extensions', exact: true }).click();
  await page.getByRole('button', { name: 'Add Hello Yokai' }).click();
  await page.getByRole('navigation', { name: 'Extension pages' }).getByRole('link', { name: 'Hello Yokai' }).waitFor();
  await page.getByRole('link', { name: 'Home', exact: true }).click();
  await page.getByRole('button', { name: 'New thread', exact: true }).click();

  const log = page.getByRole('log', { name: 'Agent conversation' });
  const picker = page.getByRole('button', { name: 'Model', exact: true });
  const textbox = page.getByRole('textbox', { name: 'Message' });
  const send = page.getByRole('button', { name: 'Send message', exact: true });
  await textbox.fill('First Ollama prompt');
  await send.click();
  await log.getByText('Ollama first reply.', { exact: true }).waitFor();

  await picker.and(page.locator(':enabled')).click();
  await page.getByRole('tab', { name: 'LM Studio', exact: true }).click();
  await page.getByRole('option', { name: 'fixture-lm-studio', exact: true }).click();
  await picker.locator('img[src*="lm-studio"]').evaluate((img: HTMLImageElement) => img.decode());
  await textbox.fill('Use the Echo tool');
  await send.click();
  const approval = page.getByRole('region', { name: 'Approval required' });
  await approval.getByLabel('Arguments').filter({ hasText: 'LM Studio' }).waitFor();
  await approval.getByRole('button', { name: 'Full request' }).click();
  await approval.getByLabel('Operation details').filter({ hasText: /"text": "LM Studio"/ }).waitFor();
  assert.equal(requests.length, 2);
  await approval.getByRole('button', { name: 'Allow once' }).click();
  await log.getByText('LM Studio received Echo.', { exact: true }).waitFor();
  await log.getByText('Ollama first reply.', { exact: true }).waitFor();

  const restored = await relaunch();
  await restored.getByRole('link', { name: 'First Ollama prompt', exact: true }).click();
  await restored.getByRole('log', { name: 'Agent conversation' }).getByText('LM Studio received Echo.', { exact: true }).waitFor();
  await restored.getByRole('textbox', { name: 'Message' }).waitFor();
  await restored.getByRole('button', { name: 'Model', exact: true }).getByText('fixture-lm-studio', { exact: true }).waitFor();
  await restored.getByRole('textbox', { name: 'Message' }).fill('Check native history');
  await restored.getByRole('button', { name: 'Send message', exact: true }).click();
  await restored.getByRole('log', { name: 'Agent conversation' }).getByText('LM Studio context restored.', { exact: true }).waitFor();
});

test('the slash menu offers the selected agent’s commands before a thread starts', async (context) => {
  const { page } = await launchWorkbench(context, true, true);
  const message = page.getByRole('textbox', { name: 'Message' });
  const menu = page.locator('[data-slot="trigger-menu-content"][data-open]');
  await message.fill('/comp');
  await menu.getByRole('option', { name: /^compact.*Summarize older messages/ }).click();
  assert.equal(await message.innerText(), '/compact ');
});

test('the slash menu cards can be entered, moved through and chosen from with the keyboard', async (context) => {
  const { page } = await launchWorkbench(context, true, true);
  const message = page.getByRole('textbox', { name: 'Message' });
  const menu = page.locator('[data-slot="trigger-menu-content"][data-open]');
  const active = page.locator('.ui-slash-card [data-active]');
  await message.pressSequentially('/');
  const model = menu.getByRole('option', { name: /^Model/ });
  await model.waitFor();
  for (let presses = 0; presses < 8 && await model.getAttribute('data-highlighted') === null; presses++) await message.press('ArrowDown');
  await page.locator('.ui-slash-card').waitFor();
  await message.press('ArrowRight');
  await active.waitFor();
  await message.press('ArrowDown');
  // Escape leaves the card and keeps the menu.
  await message.press('Escape');
  await active.waitFor({ state: 'detached' });
  await menu.waitFor();
  await message.press('ArrowRight');
  await message.press('ArrowDown');
  await message.press('Enter');
  await menu.waitFor({ state: 'hidden' });
  assert.equal(await message.innerText(), '');
});

test('the slash menu inserts skills and agent commands and runs app and extension commands', { timeout: 45_000 }, async (context) => {
  const { application, page, workspace } = await launchWorkbench(context);
  const release = path.join(workspace, '.agents', 'skills', 'release-notes');
  const oversized = path.join(workspace, '.agents', 'skills', 'long-note');
  const text = '# Release notes\n\nCheck each item before writing.';
  await Promise.all([release, oversized].map((folder) => mkdir(folder, { recursive: true })));
  await writeFile(path.join(release, 'SKILL.md'), text);
  await writeFile(path.join(oversized, 'SKILL.md'), 'x'.repeat(8300));
  await application.evaluate(({ dialog }, folder) => {
    dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [folder] });
  }, workspace);
  await page.getByRole('link', { name: 'Extensions', exact: true }).click();
  await page.getByRole('button', { name: 'Add Hello Yokai' }).click();
  await page.getByRole('navigation', { name: 'Extension pages' }).getByRole('link', { name: 'Hello Yokai' }).waitFor();
  await page.getByRole('link', { name: 'Home', exact: true }).click();

  await page.getByRole('button', { name: 'Add project', exact: true }).click();
  const project = page.getByRole('dialog', { name: 'New project' });
  await project.getByRole('textbox', { name: 'Project name' }).fill('Release project');
  await project.getByRole('button', { name: 'Add folders' }).click();
  await project.getByRole('button', { name: 'Create project' }).click();
  await page.getByRole('heading', { name: 'Release project', level: 1 }).waitFor();
  await page.getByRole('button', { name: 'New thread', exact: true }).click();

  const message = page.getByRole('textbox', { name: 'Message' });
  const menu = page.locator('[data-slot="trigger-menu-content"][data-open]');
  async function choose(typed: string, name: string) {
    await message.fill('');
    await message.pressSequentially(typed);
    await menu.getByRole('option', { name: new RegExp('^' + name) }).click();
  }

  await message.pressSequentially('/');
  await menu.getByRole('option', { name: /^release-notes/ }).waitFor();
  assert.equal(await menu.getByRole('option', { name: /^delete/ }).count(), 0);
  await message.press('Escape');
  await menu.waitFor({ state: 'hidden' });

  await message.fill('');
  await message.pressSequentially('/rel');
  await menu.getByRole('option', { name: /^release-notes/ }).waitFor();
  await message.press('Enter');
  await page.waitForFunction((expected) => document.querySelector<HTMLElement>('[aria-label="Message"]')?.innerText === expected, text);

  await choose('/long', 'long-note');
  await page.getByText(/exceed the .* character limit/).waitFor();
  assert.equal(await message.innerText(), '');

  await choose('/say', 'say-hello');
  await page.getByText(/Hello/).first().waitFor();
  assert.equal(await message.innerText(), '');

  await choose('/project', 'project');
  await page.getByRole('option', { name: 'No project', exact: true }).waitFor();
  await page.keyboard.press('Escape');

  await message.fill('Start the thread.');
  await page.getByRole('button', { name: 'Send message', exact: true }).click();
  const log = page.getByRole('log', { name: 'Agent conversation' });
  await log.getByText(/Mock response complete/).waitFor();

  await choose('/summ', 'summarize');
  assert.equal(await message.innerText(), '/summarize ');

  await choose('/delete', 'delete');
  const confirm = page.getByRole('dialog', { name: 'Delete thread?' });
  await confirm.getByRole('button', { name: 'Cancel' }).click();
  await confirm.waitFor({ state: 'hidden' });
  assert.equal(await message.innerText(), '');

  await choose('/new', 'new');
  await page.getByRole('heading', { name: 'Start a conversation' }).waitFor();
});

test('Command palette opens projects and files, shares thread pins and restores saved choices', { timeout: 40_000 }, async context => {
  const project = randomUUID();
  const { page, relaunch } = await launchWorkbench(context, false, false, {
    prepareProfile: filesProfile(project, randomUUID(), randomUUID()),
  });
  const mod = process.platform === 'darwin' ? 'Meta' : 'Control';
  const dialog = page.getByRole('dialog', { name: 'Search', exact: true });
  const field = dialog.getByRole('combobox');
  const filter = (name: string) => dialog.getByRole('button', { name, exact: true }).click();
  const option = (name: string) => dialog.getByRole('option', { name });
  const open = async () => {
    await page.keyboard.press(mod + '+k');
    await field.and(page.locator(':focus')).waitFor();
  };
  await page.getByRole('button', { name: 'File project', exact: true }).waitFor();
  await open();
  await dialog.getByText('Quick actions').waitFor();
  await filter('Actions');
  await field.fill('Keyboard shortcuts');
  await field.press(mod + '+p');
  await dialog.getByRole('button', { name: /Unpin/ }).click();
  await dialog.getByRole('button', { name: /^Pin/ }).waitFor();
  await filter('Projects');
  await dialog.getByRole('button', { name: 'Search all' }).click();
  await option('Keyboard shortcuts').waitFor();
  await field.fill('');
  await filter('Projects');
  await field.press(mod + '+p');
  await dialog.getByRole('button', { name: /Unpin/ }).waitFor();
  await field.press('Enter');
  await page.waitForURL(url => url.hash.includes(project));
  await open();
  await filter('Files');
  await field.fill('draft.txt');
  await option('draft.txt').waitFor();
  await field.press(mod + '+p');
  await dialog.getByRole('button', { name: /Unpin/ }).waitFor();
  await field.press('Enter');
  await sidePane(page).getByLabel('Selected file preview').getByText('The last file I opened').waitFor();
  await open();
  await filter('Threads');
  await field.fill('saved draft');
  await option('Files conversation').waitFor();
  await field.press(mod + '+p');
  await dialog.getByRole('button', { name: /Unpin/ }).waitFor();
  await field.press('Enter');
  await page.getByRole('log', { name: 'Agent conversation' }).waitFor();
  await open();
  await dialog.getByText('Pinned', { exact: true }).waitFor();
  await option('draft.txt').click();
  await sidePane(page).getByLabel('Selected file preview').getByText('The last file I opened').waitFor();
  const restored = await relaunch();
  await restored.getByRole('button', { name: 'Search', exact: true }).click();
  const pinned = restored.getByRole('dialog', { name: 'Search' }).getByRole('group', { name: 'Pinned' });
  await pinned.getByText('File project', { exact: true }).first().waitFor();
  assert.equal(await pinned.getByRole('option').count(), 3);
  await pinned.getByRole('option', { name: 'Files conversation' }).waitFor();
  await pinned.getByRole('option', { name: 'draft.txt' }).waitFor();
});

test('Search opens migrated conversations and SQLite preserves project membership across restart', { timeout: 35_000 }, async (context) => {
  const projectId = randomUUID();
  const threadId = randomUUID();
  const legacySettings = JSON.stringify({ version: 1, external: {}, local: {} });
  let legacyThreads = '';
  const code = 'const status = "<ready>";\n  console.log(status);\n';
  const markdown = [
    'The marigold checklist passed.', '### Release summary', '- **Ready** to publish', '- Run a final check',
    '| Check | Result |\n| --- | --- |\n| Build | Passed |',
    '```typescript\n' + code + '```',
    '[Release guide](https://example.com/guide) and [Untrusted link](javascript:alert(1)).',
    '<img src="https://example.com/pixel" alt="Tracking pixel">',
  ].join('\n\n');
  const { application, page, profile, relaunch } = await launchWorkbench(context, false, false, {
    async prepareProfile(directory) {
      const workbench = path.join(directory, 'workbench');
      await mkdir(workbench);
      const projects = [{ id: projectId, name: 'Imported project', folders: [{ id: randomUUID(), root: directory }] }];
      legacyThreads = JSON.stringify({ version: 2, sessions: [{ id: threadId, projectId, title: 'Saved conversation', provider: 'mock', turns: [
        { id: randomUUID(), prompt: 'Review release readiness', response: markdown, status: 'completed' },
      ] }] });
      await Promise.all([
        writeFile(path.join(workbench, 'projects.json'), JSON.stringify({ version: 2, projects })),
        writeFile(path.join(workbench, 'threads.json'), legacyThreads),
        writeFile(path.join(workbench, 'settings.json'), legacySettings),
      ]);
    },
  });
  await page.getByRole('button', { name: 'Imported project', exact: true }).waitFor();
  await page.getByRole('button', { name: 'Search', exact: true }).click();
  const search = page.getByRole('dialog', { name: 'Search' });
  await search.getByRole('combobox').fill('marigold');
  const result = search.getByRole('option', { name: 'Saved conversation' });
  await result.getByText(/marigold/).waitFor();
  await page.keyboard.press('Enter');
  const log = page.getByRole('log', { name: 'Agent conversation' });
  await log.getByText('The marigold checklist passed.', { exact: true }).waitFor();
  await log.getByRole('heading', { name: 'Release summary' }).waitFor();
  assert.equal(await log.getByRole('listitem').count(), 2);
  await log.getByRole('table').getByRole('cell', { name: 'Passed' }).waitFor();
  const highlighted = log.locator('pre .hljs-keyword').getByText('const', { exact: true });
  await highlighted.waitFor();
  assert.equal(await log.locator('pre code').evaluate((element) => getComputedStyle(element).backgroundColor), 'rgba(0, 0, 0, 0)');
  assert.equal(await log.getByRole('link', { name: 'Untrusted link' }).count(), 0);
  assert.equal(await log.getByRole('img', { name: 'Tracking pixel' }).count(), 0);
  await application.evaluate(({ clipboard, shell }) => {
    clipboard.writeText = async (value) => { Reflect.set(clipboard, 'testCopy', value); };
    shell.openExternal = async (value) => { Reflect.set(shell, 'testLink', value); };
  });
  const copyCode = log.getByRole('button', { name: 'Copy code' });
  assert.equal((await copyCode.textContent())?.trim(), '');
  await copyCode.click();
  await log.getByRole('status').filter({ hasText: 'Copied' }).waitFor({ state: 'attached' });
  assert.equal(await application.evaluate(({ clipboard }) => Reflect.get(clipboard, 'testCopy')), code);
  await log.getByRole('link', { name: 'Release guide' }).click();
  assert.equal(await application.evaluate(({ shell }) => Reflect.get(shell, 'testLink')), 'https://example.com/guide');
  assert.ok(page.url().includes(threadId));
  const restored = await relaunch();
  await restored.getByRole('button', { name: 'Search', exact: true }).click();
  await restored.getByRole('dialog', { name: 'Search' }).getByRole('combobox').fill('readiness');
  await restored.getByRole('option', { name: 'Saved conversation' }).click();
  await restored.getByRole('group', { name: 'Imported project' }).getByRole('link', { name: 'Saved conversation' }).waitFor();
  const workbench = path.join(profile, 'workbench');
  assert.ok((await stat(path.join(workbench, 'workbench.sqlite'))).size > 0);
  assert.equal(await readFile(path.join(workbench, 'threads.json'), 'utf8'), legacyThreads);
  assert.equal(await readFile(path.join(workbench, 'settings.json'), 'utf8'), legacySettings);
});

test('Yokai reopens the thread that was last open', { timeout: 45_000 }, async (context) => {
  const { page, relaunch } = await launchWorkbench(context);
  const threads = (target: typeof page) => target.getByRole('navigation', { name: 'Standalone threads' }).getByRole('link');
  for (const prompt of ['First thread', 'Second thread']) {
    await page.getByRole('button', { name: 'New thread', exact: true }).click();
    await page.getByRole('textbox', { name: 'Message' }).fill(prompt);
    await page.getByRole('button', { name: 'Send message' }).click();
    await page.getByRole('log', { name: 'Agent conversation' }).getByText(/Mock response complete/).waitFor();
  }
  await threads(page).filter({ hasText: 'First thread' }).click();
  // Looking around elsewhere keeps the thread that was open.
  await page.getByRole('button', { name: 'New thread', exact: true }).click();
  await page.getByRole('heading', { name: 'Start a conversation' }).waitFor();

  const restored = await relaunch();
  await restored.getByRole('log', { name: 'Agent conversation' }).getByText(/Prompt: First thread/).waitFor();
  assert.equal(await threads(restored).filter({ hasText: 'First thread' }).getAttribute('aria-current'), 'page');
});

test('project threads and interrupted approvals survive a desktop restart', { timeout: 40_000 }, async (context) => {
  const { application, page, workspace, relaunch } = await launchWorkbench(context, true);
  await application.evaluate(({ dialog }, folder) => {
    dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [folder] });
  }, workspace);
  await page.getByRole('button', { name: 'Add project', exact: true }).click();
  const modal = page.getByRole('dialog', { name: 'New project' });
  await modal.getByRole('textbox', { name: 'Project name' }).fill('Durable workspace');
  await modal.getByRole('button', { name: 'Add folders' }).click();
  await modal.getByRole('button', { name: 'Create project' }).click();
  await page.getByRole('heading', { name: 'Durable workspace', level: 1 }).waitFor();

  await page.getByRole('button', { name: 'New thread', exact: true }).click();
  await page.getByRole('button', { name: 'Model', exact: true }).click();
  await page.getByRole('option', { name: 'Fast', exact: true }).click();
  await page.getByRole('button', { name: 'Model', exact: true }).getByText('Fast', { exact: true }).waitFor();
  await page.getByRole('textbox', { name: 'Message' }).fill('model');
  await page.getByRole('button', { name: 'Send message' }).click();
  await page.getByRole('log', { name: 'Agent conversation' }).getByText(/Model: fast/).waitFor();

  await page.getByRole('button', { name: 'New thread', exact: true }).click();
  await page.getByRole('button', { name: 'Model', exact: true }).click();
  await page.getByRole('tab', { name: 'Mock', exact: true }).click();
  await page.getByRole('option', { name: 'Mock agent', exact: true }).click();
  await page.getByRole('textbox', { name: 'Message' }).fill('Persist this reply');
  await page.getByRole('button', { name: 'Send message' }).click();
  await page.getByText('Response complete.', { exact: true }).waitFor();
  await page.getByRole('combobox', { name: 'Scenario', exact: true }).click();
  await page.getByRole('option', { name: 'Request approval', exact: true }).click();
  await page.getByRole('textbox', { name: 'Message' }).fill('Interrupt this approval');
  await page.getByRole('button', { name: 'Send message' }).click();
  await page.getByRole('button', { name: 'Allow once' }).waitFor();

  const restored = await relaunch();
  const project = restored.getByRole('group', { name: 'Durable workspace', exact: true });
  const log = restored.getByRole('log', { name: 'Agent conversation' });
  await project.getByRole('link', { name: 'Persist this reply', exact: true }).click();
  await log.getByText(/Prompt: Persist this reply/).waitFor();
  assert.equal(await log.getByText(/Work(ed|ing) for/).count(), 0);
  await log.locator('[data-turn-summary]').click();
  await log.getByRole('region', { name: 'Approval decisions' }).getByText('Expired', { exact: true }).waitFor();
  await log.getByText('Response interrupted when Yokai closed.', { exact: true }).waitFor();
  assert.equal(await restored.getByRole('button', { name: 'Allow once' }).count(), 0);
  await restored.getByRole('textbox', { name: 'Message' }).fill('Continue after restart');
  await restored.getByRole('button', { name: 'Send message' }).click();
  await log.getByText(/Prompt: Continue after restart/).waitFor();
  await restored.getByRole('button', { name: 'Search', exact: true }).click();
  const search = restored.getByRole('dialog', { name: 'Search', exact: true });
  await search.getByRole('combobox').fill('continue after restart');
  await search.getByRole('option', { name: 'Persist this reply' }).click();
  await search.waitFor({ state: 'hidden' });
  await project.getByRole('link', { name: 'model', exact: true }).click();
  await log.getByText(/Model: fast/).waitFor();
  await restored.getByRole('textbox', { name: 'Message' }).fill('check resumed context');
  await restored.getByRole('button', { name: 'Send message', exact: true }).click();
  await log.getByText(/Resumed: true/).waitFor();
  assert.equal(await log.getByRole('article').count(), 2);
  assert.equal(await log.getByText(/Provider replay/).count(), 0);
});

test('a saved thread with no provider session continues from its transcript without asking', { timeout: 45_000 }, async (context) => {
  const { application, page, workspace, profile, relaunch } = await launchWorkbench(context, true);
  await application.evaluate(({ dialog }, folder) => {
    dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [folder] });
  }, workspace);
  await page.getByRole('button', { name: 'New thread', exact: true }).click();
  await page.getByRole('button', { name: 'Model', exact: true }).click();
  await page.getByRole('option', { name: 'Fast', exact: true }).click();
  await page.getByRole('textbox', { name: 'Message' }).fill('Remember the violet key');
  await page.getByRole('button', { name: 'Send message' }).click();
  await page.getByText('Response complete.', { exact: true }).waitFor();

  await application.close();
  const database = new DatabaseSync(path.join(profile, 'workbench', 'workbench.sqlite'));
  database.exec('UPDATE threads SET resume = NULL');
  database.close();

  const restored = await relaunch();
  await restored.getByRole('link', { name: 'Remember the violet key', exact: true }).click();
  await restored.getByRole('textbox', { name: 'Message' }).fill('What should you remember?');
  assert.equal(await restored.getByRole('button', { name: 'Continue from transcript' }).count(), 0);
  assert.equal(await restored.getByRole('button', { name: 'Connection options' }).count(), 0);
  await restored.getByRole('button', { name: 'Send message' }).click();
  await restored.getByRole('log', { name: 'Agent conversation' }).getByText(/I remember the violet key from the transcript/).waitFor();
});

test('a saved thread can continue past 24 turns when the provider loses its session', { timeout: 45_000 }, async (context) => {
  const { application, page, workspace, profile, relaunch } = await launchWorkbench(context, true);
  await application.evaluate(({ dialog }, folder) => {
    dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [folder] });
  }, workspace);
  await page.getByRole('button', { name: 'New thread', exact: true }).click();
  await page.getByRole('button', { name: 'Model', exact: true }).click();
  await page.getByRole('option', { name: 'Fast', exact: true }).click();
  await page.getByRole('textbox', { name: 'Message' }).fill('Remember the violet key');
  await page.getByRole('button', { name: 'Send message' }).click();
  await page.getByText('Response complete.', { exact: true }).waitFor();
  const original = page.url();
  assert.match(original, /[?&]session=[\da-f-]{36}/);
  const originalLog = page.getByRole('log', { name: 'Agent conversation' });
  for (let turn = 2; turn <= 24; turn++) {
    await page.getByRole('textbox', { name: 'Message' }).fill(`Saved message ${turn}`);
    await page.getByRole('button', { name: 'Send message' }).click();
    await originalLog.getByText(`Grok turn ${turn}. Reply received.`, { exact: true }).waitFor();
    await page.getByText('Response complete.', { exact: true }).waitFor();
  }

  await writeFile(path.join(workspace, '.forget-session'), '');
  const restored = await relaunch();
  await restored.getByRole('link', { name: 'Remember the violet key', exact: true }).click();
  await restored.getByRole('alert').filter({ hasText: /Couldn’t reconnect/ }).waitFor();
  const fallback = restored.getByRole('button', { name: 'Continue from transcript', exact: true });
  const log = restored.getByRole('log', { name: 'Agent conversation' });
  await fallback.press('Enter');
  const message = restored.getByRole('textbox', { name: 'Message' });
  await message.and(restored.locator(':focus')).waitFor();
  assert.equal(await log.getByRole('article').count(), 24);
  await message.fill('What should you remember?');
  await restored.getByRole('button', { name: 'Send message' }).click();
  await log.getByText(/I remember the violet key from the transcript/).waitFor();
  await restored.getByText('Response complete.', { exact: true }).waitFor();
  assert.equal(restored.url(), original);
  assert.equal(await log.getByRole('article').count(), 25);
  assert.equal(await log.getByText('What should you remember?', { exact: true }).count(), 1);
  assert.equal(await log.getByText(/Saved transcript:/).count(), 0);

  const deferResume = path.join(profile, '.defer-resume');
  await writeFile(deferResume, '');
  const reopened = await relaunch();
  await reopened.getByRole('link', { name: 'Remember the violet key', exact: true }).click();
  const reopenedMessage = reopened.getByRole('textbox', { name: 'Message' });
  const send = reopened.getByRole('button', { name: 'Send message' });
  await reopenedMessage.fill('check resumed context');
  assert.equal(await send.isDisabled(), true);
  assert.equal(await reopened.getByText(/Saved Grok Build transcript|Connecting to Grok Build/).count(), 0);
  await rm(deferResume);
  await send.and(reopened.locator(':enabled')).waitFor();
  assert.equal(await reopenedMessage.innerText(), 'check resumed context');
  assert.equal(await reopenedMessage.evaluate((element) => element === document.activeElement), true);
  await send.click();
  const reopenedLog = reopened.getByRole('log', { name: 'Agent conversation' });
  await reopenedLog.getByText(/Resumed: true/).waitFor();
  assert.equal(await reopenedLog.getByRole('article').count(), 26);
  assert.equal(await reopenedLog.getByText('Remember the violet key', { exact: true }).count(), 1);
  assert.equal(reopened.url(), original);

  await reopenedMessage.fill('fill context window');
  await reopened.getByRole('button', { name: 'Send message' }).click();
  await reopenedLog.getByText('The model’s context window is full.', { exact: true }).waitFor();
  assert.equal(await reopenedLog.getByRole('article').count(), 27);

  const recovered = await relaunch();
  await recovered.getByRole('link', { name: 'Remember the violet key', exact: true }).click();
  await recovered.getByText(/Your next message will start a fresh Grok Build session/).waitFor();
  await recovered.getByRole('textbox', { name: 'Message' }).fill('Continue with a shorter context');
  await recovered.getByRole('button', { name: 'Send message' }).click();
  const recoveredLog = recovered.getByRole('log', { name: 'Agent conversation' });
  await recoveredLog.getByText(/Recovered the violet key from the shorter context/).waitFor();
  assert.equal(await recoveredLog.getByRole('article').count(), 28);
  assert.equal(await recoveredLog.getByText('fill context window', { exact: true }).count(), 1);
  assert.equal(await recoveredLog.getByText('Remember the violet key', { exact: true }).count(), 1);
  assert.equal(await recoveredLog.getByText('The user asked the agent to remember a violet key.', { exact: true }).count(), 0);
  assert.equal(recovered.url(), original);
});

test('only Grok Build reuses cached models while Codex checks the signed-in account after restart', { timeout: 30_000 }, async (context) => {
  const { page, profile, relaunch } = await launchWorkbench(context, true, true);
  async function openModels(target: typeof page) {
    await target.getByRole('button', { name: 'New thread', exact: true }).click();
    await target.getByRole('button', { name: 'Model', exact: true }).click();
  }
  async function expectModel(target: typeof page, provider: 'Grok Build' | 'Codex', model: string) {
    await target.getByRole('tab', { name: provider, exact: true }).click();
    await target.getByRole('option', { name: model, exact: true }).waitFor();
  }

  await openModels(page);
  await expectModel(page, 'Grok Build', 'Standard');
  await expectModel(page, 'Codex', 'Standard');

  const gate = path.join(profile, '.defer-catalogs');
  await writeFile(gate, '');
  await writeFile(path.join(profile, '.updated-catalogs'), '');
  const restored = await relaunch();
  await openModels(restored);
  await expectModel(restored, 'Grok Build', 'Standard');
  await restored.getByRole('tab', { name: 'Codex', exact: true }).click();
  assert.equal(await restored.getByRole('option', { name: 'Standard', exact: true }).count(), 0);
  // The default is there to use before the list is.
  await restored.getByRole('option', { name: 'Codex default', exact: true }).click();
  await restored.getByRole('dialog', { name: 'Model', exact: true }).waitFor({ state: 'hidden' });
  await restored.getByRole('button', { name: 'Model', exact: true }).getByText('Codex default', { exact: true }).waitFor();
  await rm(gate);
  await restored.getByRole('button', { name: 'Model', exact: true }).click();
  await expectModel(restored, 'Codex', 'Updated Standard');
  await expectModel(restored, 'Grok Build', 'Updated Standard');
});

test('Codex excludes hidden models and uses the account default before the first prompt', { timeout: 30_000 }, async (context) => {
  const { application, page, workspace } = await launchWorkbench(context, false, true);
  await application.evaluate(({ dialog }, folder) => {
    dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [folder] });
  }, workspace);
  const button = (name: string) => page.getByRole('button', { name, exact: true });
  await button('Add project').click();
  await page.getByRole('textbox', { name: 'Project name' }).fill('Model workspace');
  await button('Add folders').click();
  await button('Create project').click();
  await page.getByRole('heading', { name: 'Model workspace', level: 1 }).waitFor();
  await button('New thread').click();
  const checkModels = async () => {
    await button('Model').getByText('Standard', { exact: true }).waitFor();
    await button('Model').click();
    await page.getByRole('option', { name: 'Fast', exact: true }).waitFor();
    assert.equal(await page.getByRole('option', { name: 'Unavailable model' }).count(), 0);
    await page.keyboard.press('Escape');
  };
  await checkModels();
  await page.getByRole('textbox', { name: 'Message' }).fill('model');
  await button('Send message').click();
  await page.getByRole('log').getByText(/Codex turn 1. Model: standard/).waitFor();
  await checkModels();
});

test('Codex child approvals and background command controls stay scoped after the reply', { timeout: 30_000 }, async (context) => {
  const { application, page, workspace } = await launchWorkbench(context, false, true);
  await application.evaluate(({ dialog }, folder) => {
    dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [folder] });
  }, workspace);
  const button = (name: string) => page.getByRole('button', { name, exact: true });
  await button('New thread').click();
  await page.getByRole('textbox', { name: 'Message' }).fill('delegate');
  await button('Send message').click();
  const childCard = page.getByRole('region', { name: 'Approval required' });
  await childCard.getByRole('heading', { name: 'Run this command?', exact: true }).waitFor();
  await childCard.getByText('Subagent Explorer', { exact: true }).waitFor();
  await childCard.getByLabel('Command', { exact: true }).filter({ hasText: 'cat notes' }).waitFor();
  const dock = page.getByRole('region', { name: 'Agent activity' });
  await dock.getByText('Explorer', { exact: true }).click();
  await dock.getByText('Check the docs').waitFor();
  await dock.getByText('Reading notes').waitFor();
  await button('Deny').click();
  const log = page.getByRole('log', { name: 'Agent conversation' });
  await log.getByText(/Delegation done/).waitFor();
  await dock.getByText('Child result deny').waitFor();
  await dock.getByText('Completed', { exact: true }).waitFor();
  assert.equal(await log.getByText(/Child result/).count(), 0);
  assert.equal(await dock.getByText('Unrelated task').count(), 0);
  await dock.getByText('preview server', { exact: true }).click();
  await dock.getByText('ready on localhost').waitFor();
  await dock.getByText('Started by Explorer').waitFor();
  await button('Stop preview server').click();
  await dock.getByText('Stopped', { exact: true }).waitFor();
  assert.equal(await button('Stop preview server').count(), 0);
  assert.equal(await button('Stop response').count(), 0);
});

test('Codex applies the chosen access level and steers only the running turn', { timeout: 30_000 }, async (context) => {
  const { application, page, workspace } = await launchWorkbench(context, false, true);
  await application.evaluate(({ dialog }, folder) => {
    dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [folder] });
  }, workspace);
  const button = (name: string) => page.getByRole('button', { name, exact: true });
  const log = page.getByRole('log', { name: 'Agent conversation' });
  const input = page.getByRole('textbox', { name: 'Message' });
  const access = page.getByRole('combobox', { name: 'Access', exact: true });
  await button('Add project').click();
  await page.getByRole('textbox', { name: 'Project name' }).fill('Steering workspace');
  await button('Add folders').click();
  await button('Create project').click();
  await page.getByRole('heading', { name: 'Steering workspace', level: 1 }).waitFor();
  await button('New thread').click();
  await access.getByText('Ask', { exact: true }).waitFor();
  await access.click();
  await page.getByRole('option', { name: /^Full access/ }).waitFor();
  assert.equal(await page.getByRole('option').count(), 4);
  await page.getByRole('option', { name: /^Ask/ }).click();
  await input.fill('show mode');
  await button('Send message').click();
  await log.getByText(/Active mode is workspace-write/).waitFor();

  // The `+` menu keeps each row on one line and opens the levels to its side.
  await button('Add').and(page.locator(':enabled')).click();
  const accessRow = page.getByRole('menuitem', { name: /^Access/ });
  for (const row of [accessRow, page.getByRole('menuitem', { name: 'Attach files' }), page.getByRole('menuitemcheckbox', { name: 'Plan mode' })]) {
    // Its layout height, which the opening animation does not scale.
    assert.equal(await row.evaluate((element) => (element as HTMLElement).offsetHeight), 28);
  }
  await accessRow.press('ArrowRight');
  const levels = page.getByRole('menuitemradio');
  await levels.first().waitFor();
  assert.deepEqual((await levels.allInnerTexts()).map((text) => text.trim()), ['Ask', 'Accept edits', 'Auto', 'Full access']);
  await page.getByRole('menuitemradio', { name: 'Auto' }).click();
  await access.getByText('Auto', { exact: true }).waitFor();
  await levels.first().waitFor({ state: 'detached' });
  await input.fill('stop');
  await button('Send message').click();
  await log.getByText(/Codex turn 2/).waitFor();
  assert.ok(await access.isDisabled());
  const hint = page.getByText(/to steer$/);
  await hint.waitFor();
  assert.equal(await button('Steer').count(), 0);
  const stop = button('Stop response');
  const stopBox = await stop.boundingBox();
  assert.ok(stopBox && stopBox.width === 32 && stopBox.height === 32);
  for (const item of [input, hint, button('Add')]) {
    const box = await item.boundingBox();
    assert.ok(box && Math.abs(box.y + box.height / 2 - stopBox.y - 16) <= 1);
  }
  await input.fill('First line');
  await input.press('Shift+Enter');
  await input.pressSequentially('Second line');
  assert.equal(await input.innerText(), 'First line\nSecond line');
  const multiline = await input.boundingBox();
  const alignedStop = await stop.boundingBox();
  assert.ok(multiline && alignedStop && multiline.height > 32 &&
    Math.abs(multiline.y + multiline.height - alignedStop.y - alignedStop.height) <= 1);
  await page.setViewportSize({ width: 460, height: 640 });
  const narrowHint = await hint.boundingBox();
  const narrowInput = await input.boundingBox();
  const narrowStop = await stop.boundingBox();
  assert.ok(narrowHint && narrowInput && narrowStop && narrowHint.y >= narrowInput.y + narrowInput.height &&
    narrowStop.x + narrowStop.width <= 460 && narrowInput.width >= 120);
  await page.setViewportSize({ width: 1180, height: 770 });
  await input.fill('too late');
  await input.press('Enter');
  await page.getByText(/Codex cannot take instructions now/).waitFor();
  assert.equal(await input.innerText(), 'too late');
  await input.fill('Focus on the README');
  await input.press('Enter');
  await log.getByText(/Adjusted in auto-review mode/).waitFor();
  await log.getByText('Steered', { exact: true }).waitFor();
  await log.getByText('Focus on the README', { exact: true }).waitFor();
  assert.equal(await log.getByRole('article').count(), 2);
  assert.equal(await input.innerText(), '');
  await input.fill('stop');
  await button('Send message').click();
  await hint.waitFor();
  await input.fill('hold');
  await input.press('Enter');
  await button('Stop response').click();
  await log.getByText('Response stopped.').waitFor();
  assert.equal(await input.innerText(), 'hold');
});

async function togglePlan(page: Page) {
  await page.getByRole('button', { name: 'Add', exact: true }).and(page.locator(':enabled')).click();
  await page.getByRole('menuitemcheckbox', { name: /^Plan mode/ }).click();
}

test('Codex plans read-only, accepts revisions and implements at the chosen access level', { timeout: 35_000 }, async (context) => {
  const { application, page, workspace, relaunch } = await launchWorkbench(context, false, true);
  await application.evaluate(({ dialog }, folder) => {
    dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [folder] });
  }, workspace);
  const button = (name: string) => page.getByRole('button', { name, exact: true });
  const input = page.getByRole('textbox', { name: 'Message' });
  // Plan mode is a row of the slash menu. Reading or flipping it leaves the draft as it was.
  const planning = async (flip = false) => {
    const draft = await input.innerText();
    await input.fill('/');
    const row = page.getByRole('option', { name: /^Plan mode/ });
    await row.waitFor();
    const on = /\bOn$/.test((await row.innerText()).trim());
    if (flip) await row.click();
    await input.fill(draft);
    return on;
  };
  await button('New thread').click();
  await page.getByRole('combobox', { name: 'Access', exact: true }).click();
  await page.getByRole('option', { name: /^Full access/ }).click();
  assert.equal(await button('Plan mode').count(), 0);
  assert.equal(await planning(), false);
  await planning(true);
  assert.equal(await planning(), true);
  await input.fill('design');
  await button('Send message').click();
  await button('Implement plan').waitFor();
  const plans = page.getByRole('region', { name: 'Proposed plan' });
  await plans.getByText('schema', { exact: true }).waitFor();
  assert.doesNotMatch(await plans.innerText(), /Draft preview/);
  await button('Request changes').click();
  assert.equal(await planning(), true);
  assert.ok(await input.evaluate((node) => document.activeElement === node));
  await input.fill('revise');
  await input.press('Enter');
  await plans.getByText('Revised steps').waitFor();
  await input.fill('Unsent draft');
  await button('Implement plan').click();
  await page.getByText('Implementation using danger-full-access').waitFor();
  assert.equal(await input.innerText(), 'Unsent draft');
  assert.equal(await planning(), false);
  assert.equal(await button('Implement plan').count(), 0);
  const restored = await relaunch();
  await restored.getByRole('region', { name: 'Proposed plan' }).getByText('Revised steps').waitFor();
  // Full access does not survive a restart.
  await restored.getByRole('combobox', { name: 'Access', exact: true }).getByText('Ask', { exact: true }).waitFor();
});

test('Codex shows only the latest turn patch and restores its line numbers after restart', { timeout: 35_000 }, async (context) => {
  const { application, page, workspace, relaunch } = await launchWorkbench(context, false, true);
  await application.evaluate(({ dialog }, folder) => {
    dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [folder] });
  }, workspace);
  await page.getByRole('button', { name: 'New thread', exact: true }).click();
  await page.getByRole('textbox', { name: 'Message' }).fill('turn patch');
  await page.getByRole('button', { name: 'Send message' }).click();
  const check = async (window: typeof page) => {
    const card = window.getByRole('log').getByRole('region', { name: 'Changed files' });
    await card.getByText('1 file changed').waitFor();
    assert.doesNotMatch(await card.innerText(), /transient/);
    await card.getByRole('button', { name: 'View changes', exact: true }).press('Enter');
    const patch = sidePane(window).getByRole('region', { name: 'Changes', exact: true }).locator('[data-file="demo.ts"]');
    await patch.getByText('final version', { exact: true }).waitFor();
    assert.match(await patch.innerText(), /43/);
    assert.match(await patch.innerText(), /before/);
  };
  await check(page);
  const restored = await relaunch();
  await check(restored);
  // An older reply opens its own changes, not the latest turn's.
  await restored.getByRole('textbox', { name: 'Message' }).fill('turn patch');
  await restored.getByRole('button', { name: 'Send message' }).click();
  const view = restored.getByRole('log').getByRole('button', { name: 'View changes', exact: true });
  await view.nth(1).waitFor();
  const shown = sidePane(restored).getByRole('tablist', { name: 'Changes shown', exact: true });
  await view.first().press('Enter');
  await shown.getByRole('tab', { name: /^Earlier turn/ }).waitFor();
  await view.nth(1).press('Enter');
  await shown.getByRole('tab', { name: /^Last turn/ }).waitFor();
});

test('Codex forks at the selected reply, keeps the original draft and resumes the fork', { timeout: 35_000 }, async (context) => {
  const { application, page, workspace, relaunch } = await launchWorkbench(context, false, true);
  await application.evaluate(({ dialog }, folder) => {
    dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [folder] });
  }, workspace);
  const button = (name: string) => page.getByRole('button', { name, exact: true });
  const input = page.getByRole('textbox', { name: 'Message' });
  const log = page.getByRole('log', { name: 'Agent conversation' });
  const fork = button('Fork conversation');
  await button('New thread').click();
  await input.fill('First question');
  await button('Send message').click();
  await fork.waitFor();
  await input.fill('Second question');
  await button('Send message').click();
  await fork.nth(1).waitFor();
  await input.fill('Original draft');
  const links = page.getByRole('navigation', { name: 'Standalone threads' }).getByRole('link');
  const original = await links.first().getAttribute('href');
  assert.ok(original);
  await page.setViewportSize({ width: 600, height: 750 });
  await fork.first().press('Enter');
  await page.getByRole('heading', { name: /^Fork · / }).waitFor();
  await input.and(page.locator(':focus')).waitFor();
  assert.equal(await input.innerText(), '');
  assert.equal(await log.getByRole('article').count(), 1);
  await log.getByText('First question').waitFor();
  await log.getByText('Codex turn 1.').waitFor();
  assert.equal(await log.getByText('Second question').count(), 0);
  await input.fill('identify');
  await input.press('Enter');
  await log.getByText(/fork-thread workspace-write/).waitFor();
  await page.setViewportSize({ width: 1180, height: 770 });
  await page.locator('a[href="' + original + '"]').click();
  await log.getByText('Second question').waitFor();
  assert.equal(await input.innerText(), 'Original draft');
  assert.equal(await log.getByText(/fork-thread/).count(), 0);
  await page.getByRole('link', { name: /^Fork · / }).click();
  await log.getByText(/fork-thread workspace-write/).waitFor();
  const restored = await relaunch();
  await restored.getByRole('button', { name: 'Fork conversation' }).nth(1).waitFor();
  await restored.getByRole('textbox', { name: 'Message' }).fill('identify');
  await restored.getByRole('button', { name: 'Send message' }).click();
  await restored.getByRole('log').getByText(/fork-thread workspace-write/).nth(1).waitFor();
});

test('Codex resumes a multi-folder project after restart and supports turn controls', { timeout: 45_000 }, async (context) => {
  const { application, page, workspace, relaunch } = await launchWorkbench(context, true, true);
  const shared = path.join(workspace, 'shared');
  await mkdir(shared);
  await application.evaluate(({ dialog }, folders) => {
    dialog.showOpenDialog = async () => ({ canceled: false, filePaths: folders });
  }, [workspace, shared]);

  const button = (name: string) => page.getByRole('button', { name, exact: true });
  const model = page.getByRole('button', { name: 'Model', exact: true });
  const log = page.getByRole('log', { name: 'Agent conversation' });
  async function prompt(message: string) {
    await page.getByRole('textbox', { name: 'Message' }).fill(message);
    await button('Send message').click();
  }

  await button('Add project').click();
  await page.getByRole('textbox', { name: 'Project name' }).fill('Codex workspace');
  await button('Add folders').click();
  await button('Create project').click();
  await page.getByRole('heading', { name: 'Codex workspace', level: 1 }).waitFor();
  await button('New thread').click();
  await model.click();
  const search = page.getByRole('combobox', { name: 'Search agents or models' });
  await page.getByRole('tab', { name: 'Codex', exact: true }).click();
  await page.getByRole('option', { name: 'Standard', exact: true }).waitFor();
  await page.getByRole('tab', { name: 'Grok Build', exact: true }).click();
  await search.fill('codex standard');
  await page.getByRole('tablist', { name: 'Agents' }).waitFor({ state: 'hidden' });
  assert.equal(await page.getByRole('tab', { name: 'Grok Build', exact: true, includeHidden: true }).getAttribute('aria-selected'), 'true');
  await page.getByRole('option').filter({ hasText: 'Standard' }).waitFor();
  assert.equal(await page.getByRole('option').count(), 1);
  const deferSettings = path.join(workspace, '.defer-model-settings');
  await writeFile(deferSettings, '');
  await search.press('Enter');
  const effort = page.getByRole('slider', { name: 'Effort', exact: true });
  const contextLength = page.getByRole('radiogroup', { name: 'Context length', exact: true });
  const focusedEffort = effort.and(page.locator(':focus'));
  await focusedEffort.waitFor();
  const modelDialog = page.getByRole('dialog', { name: 'Model', exact: true });
  // The agent answers nothing while the marker is there, so every setting has to come from the list already loaded.
  assert.equal(await modelDialog.locator('[aria-busy="true"]').count(), 0);
  assert.doesNotMatch(await modelDialog.innerText(), /loading|checking/i);
  await chooseEffort(effort, 'High');
  assert.equal(await contextLength.count(), 0);
  await button('Use model').and(page.locator(':enabled')).press('Enter');
  await model.getByText('High', { exact: true }).waitFor();
  await rm(deferSettings);
  await model.and(page.locator(':focus')).waitFor();
  await model.locator('img[src*="codex"]').evaluate((image: HTMLImageElement) => image.decode());
  await prompt('workspace');
  await log.getByText(/Codex turn 1\. Workspace: workspace, shared\. Model: standard\. Effort: high/).waitFor();

  await model.and(page.locator(':enabled')).click();
  await page.getByRole('option', { name: 'Fast', exact: true }).click();
  await focusedEffort.waitFor();
  await effort.press('End');
  assert.notEqual(await effort.getAttribute('aria-valuetext'), 'High');
  await button('Use model').and(page.locator(':enabled')).waitFor();
  await page.keyboard.press('Escape');
  await model.getByText('Standard', { exact: true }).waitFor();
  await writeFile(deferSettings, '');
  await model.click();
  await page.getByRole('option', { name: 'Fast', exact: true }).click();
  await focusedEffort.waitFor();
  assert.equal(await modelDialog.locator('[aria-busy="true"]').count(), 0);
  await rm(deferSettings);
  await chooseEffort(effort, 'Medium');
  await button('Use model').press('Enter');
  await model.getByText('Fast', { exact: true }).waitFor();
  await model.getByText('Medium', { exact: true }).waitFor();
  await prompt('model');
  await log.getByText(/Codex turn 2\. Model: fast\. Effort: medium/).waitFor();
  await prompt('approve');
  await button('Deny').click();
  await log.getByText(/Codex turn 3\. Permission outcome: deny/).waitFor();
  await prompt('stop');
  await log.getByText('Codex turn 4.', { exact: true }).waitFor();
  await page.getByText(/to steer$/).waitFor();
  await button('Stop response').click();
  await log.getByText('Response stopped.', { exact: true }).waitFor();

  // The thread reopens and reconnects at launch, so the folder is gone before then.
  const moved = shared + '-moved';
  await rename(shared, moved);
  const restored = await relaunch();
  await restored.getByRole('alert').filter({ hasText: /Couldn’t reconnect.*folder/i }).waitFor();
  const message = restored.getByRole('textbox', { name: 'Message' });
  await message.fill('check resumed context');
  assert.equal(await restored.getByRole('button', { name: 'Send message' }).isDisabled(), true);
  await rename(moved, shared);
  await restored.getByRole('button', { name: 'Retry connection', exact: true }).press('Enter');
  await message.and(restored.locator(':focus')).waitFor();
  assert.equal(await message.innerText(), 'check resumed context');
  const restoredModel = restored.getByRole('button', { name: 'Model', exact: true });
  await restoredModel.getByText('Fast', { exact: true }).waitFor();
  await restoredModel.getByText('Medium', { exact: true }).waitFor();
  await restored.getByRole('button', { name: 'Send message', exact: true }).click();
  const history = restored.getByRole('log', { name: 'Agent conversation' });
  await history.getByText(/Resumed: true\. Roots: shared/).waitFor();
  assert.equal(await history.getByRole('article').count(), 5);
});

test('Grok Build takes a model before the first message and changes its effort in the thread', { timeout: 35_000 }, async (context) => {
  const { application, page, workspace } = await launchWorkbench(context, true);
  await application.evaluate(({ dialog }, folder) => {
    dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [folder] });
  }, workspace);

  await page.getByRole('button', { name: 'New thread', exact: true }).click();
  const message = page.getByRole('textbox', { name: 'Message', exact: true });
  const picker = page.getByRole('button', { name: 'Model', exact: true });
  const effort = page.getByRole('slider', { name: 'Effort', exact: true });
  const use = page.getByRole('button', { name: 'Use model', exact: true });
  await picker.press('Enter');
  await page.getByRole('option', { name: 'Configurable', exact: true }).click();
  await chooseEffort(effort, 'High');
  await use.click();
  await picker.getByText('High', { exact: true }).waitFor();
  await message.fill('model');
  const send = page.getByRole('button', { name: 'Send message', exact: true });
  await send.click();
  const log = page.getByRole('log', { name: 'Agent conversation' });
  await log.getByText(/Grok turn 1\. Model: configurable\. Effort: high/).waitFor();
  await page.getByText('Response complete.', { exact: true }).waitFor();

  await picker.press('Enter');
  await chooseEffort(effort, 'Low');
  await use.click();
  await picker.getByText('Low', { exact: true }).waitFor();
  await message.fill('model');
  await send.click();
  await log.getByText(/Grok turn 2\. Model: configurable\. Effort: low/).waitFor();

  const access = page.getByRole('combobox', { name: 'Access', exact: true });
  await access.getByText('Ask', { exact: true }).waitFor();
  await togglePlan(page);
  await page.getByRole('button', { name: 'Turn off Plan mode', exact: true }).waitFor();
  await message.fill('mode');
  await send.click();
  await log.getByText(/Permissions: ask, planning/).waitFor();
  await page.getByRole('button', { name: 'New thread', exact: true }).click();
  await access.and(page.locator(':enabled')).click();
  await page.getByRole('option', { name: /^Auto/ }).click();
  await access.getByText('Auto', { exact: true }).waitFor();
  await picker.press('Enter');
  await page.getByRole('option', { name: 'Fast', exact: true }).click();
  await message.fill('mode');
  await send.click();
  await log.getByText(/Permissions: auto$/).waitFor();
});

test('Yokai asks once before an agent runs in a folder, and remembers the answer', { timeout: 40_000 }, async (context) => {
  const { application, page, workspace, profile, relaunch, current } = await launchWorkbench(context, false, false, { cursor: true, askTrust: true });
  const chooseFolder = (app: ElectronApplication) => app.evaluate(({ dialog }, folder) => {
    dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [folder] });
  }, workspace);
  const send = async (target: Page) => {
    await target.getByRole('button', { name: 'New thread', exact: true }).click();
    await target.getByRole('textbox', { name: 'Message', exact: true }).fill('state');
    await target.getByRole('button', { name: 'Send message', exact: true }).click();
  };
  /** A confirmation is a page of its own over the window. */
  const question = async (asked: Promise<Page>) => {
    const prompt = await asked;
    await prompt.getByRole('dialog', { name: `Trust ${path.basename(workspace)}?` }).waitFor();
    assert.equal(await prompt.getByRole('list', { name: 'Details' }).textContent(), workspace);
    return prompt;
  };

  await chooseFolder(application);
  let asked = application.waitForEvent('window');
  await send(page);
  let prompt = await question(asked);
  assert.equal(await prompt.evaluate(() => 'yokai' in window), false);
  assert.equal(await prompt.getByRole('button', { name: 'Cancel' }).evaluate((button) => button === document.activeElement), true);
  if (process.env.YOKAI_SCREENSHOTS) await prompt.screenshot({ path: path.join(process.env.YOKAI_SCREENSHOTS, 'folder-trust.png') });
  let closed = prompt.waitForEvent('close');
  // The view closes on the way down, so the key may have nowhere to come up.
  await prompt.keyboard.press('Escape').catch(() => {});
  await closed;
  // Cancelling starts nothing and keeps what was typed.
  const message = page.getByRole('textbox', { name: 'Message', exact: true });
  assert.equal(await message.innerText(), 'state');
  assert.equal(await page.getByRole('log', { name: 'Agent conversation' }).count(), 0);

  asked = application.waitForEvent('window');
  await page.getByRole('button', { name: 'Send message', exact: true }).click();
  prompt = await question(asked);
  closed = prompt.waitForEvent('close');
  await prompt.getByRole('button', { name: 'Trust folder' }).click();
  await closed;
  await page.getByRole('log', { name: 'Agent conversation' }).getByText(/Mode: agent/).waitFor();
  const stored = JSON.parse(await readFile(path.join(profile, 'trusted-folders.json'), 'utf8'));
  assert.deepEqual(stored, { version: 1, folders: [workspace] });

  const reopened = await relaunch();
  await chooseFolder(current());
  await send(reopened);
  await reopened.getByRole('log', { name: 'Agent conversation' }).getByText(/Mode: agent/).waitFor();
  assert.equal(current().windows().length, 1);
});

test('a Cursor thread shows its plan for approval', { timeout: 40_000 }, async (context) => {
  const { application, page, workspace } = await launchWorkbench(context, false, false, { cursor: true });
  await application.evaluate(({ dialog }, folder) => {
    dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [folder] });
  }, workspace);

  await page.getByRole('button', { name: 'New thread', exact: true }).click();
  const message = page.getByRole('textbox', { name: 'Message', exact: true });
  const picker = page.getByRole('button', { name: 'Model', exact: true });
  await picker.press('Enter');
  await page.getByRole('option', { name: 'Configurable', exact: true }).click();
  await chooseEffort(page.getByRole('slider', { name: 'Effort', exact: true }), 'High');
  await page.getByRole('button', { name: 'Use model', exact: true }).click();
  const send = page.getByRole('button', { name: 'Send message', exact: true });
  const log = page.getByRole('log', { name: 'Agent conversation' });
  await message.fill('state');
  await send.click();
  await log.getByText(/Model: configurable\. Effort: high\./).waitFor();
  await page.getByText('Response complete.', { exact: true }).waitFor();

  await message.fill('plan');
  await send.click();
  await page.getByRole('button', { name: 'Approve plan' }).click();
  await log.getByText(/"outcome":"accepted"/).waitFor();
  if (process.env.YOKAI_SCREENSHOTS) await page.screenshot({ path: path.join(process.env.YOKAI_SCREENSHOTS, 'cursor-thread.png') });
  const reply = async (words: string, expected: RegExp) => {
    await message.fill(words);
    await send.click();
    await log.getByText(expected).waitFor();
  };

  await reply('changes', /^Changed\.$/);
  const changed = log.getByRole('region', { name: 'Changed files' });
  await changed.getByText('3 files changed', { exact: true }).waitFor();

  await reply('picture', /^Drew it\.$/);
  const drawn = log.getByRole('img', { name: 'Picture the agent made: square.png' });
  await drawn.waitFor();
  await waitForImage(drawn);

  await message.fill('delegate');
  await send.click();
  await page.getByRole('button', { name: 'Allow once' }).click();
  await log.getByText('Delegated. allow-once', { exact: true }).waitFor();
  // The finished subagent stays in the Subagents tab of the right sidebar.
  const activity = page.getByRole('region', { name: 'Agent activity' });
  await activity.getByText('Find the settings', { exact: true }).waitFor();

  // Q&A replaces Plan, and both switches sit in the Add menu.
  await page.getByRole('button', { name: 'Add', exact: true }).click();
  await page.getByRole('menuitemcheckbox', { name: 'Q&A mode' }).click();
  const asking = page.getByRole('button', { name: 'Turn off Q&A mode' });
  await asking.waitFor();
  await reply('state', /Mode: ask\./);
  if (process.env.YOKAI_SCREENSHOTS) await page.screenshot({ path: path.join(process.env.YOKAI_SCREENSHOTS, 'cursor-four.png') });
  await asking.click();
  await asking.waitFor({ state: 'hidden' });

  await page.getByRole('link', { name: 'Settings', exact: true }).click();
  await openProviderPage(page, 'Cursor');
  await page.getByRole('switch', { name: 'Enable Cursor' }).waitFor();
  await page.getByRole('button', { name: 'Choose Cursor executable' }).waitFor();
  if (process.env.YOKAI_SCREENSHOTS) await page.screenshot({ path: path.join(process.env.YOKAI_SCREENSHOTS, 'cursor-settings.png') });
});

test('an HTTP-capable ACP agent runs the shared Echo tool through workbench approval', { timeout: 40_000 }, async (context) => {
  const { application, page, workspace } = await launchWorkbench(context, 'mcp');
  await application.evaluate(({ dialog }, folder) => {
    dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [folder] });
  }, workspace);
  await page.getByRole('link', { name: 'Extensions', exact: true }).click();
  await page.getByRole('button', { name: 'Add Hello Yokai' }).click();
  await page.getByRole('navigation', { name: 'Extension pages' }).getByRole('link', { name: 'Hello Yokai' }).waitFor();
  await page.getByRole('link', { name: 'Home', exact: true }).click();
  await page.getByRole('button', { name: 'New thread', exact: true }).click();
  await page.getByRole('button', { name: 'Model', exact: true }).click();
  await page.getByRole('option', { name: 'Standard', exact: true }).click();

  const log = page.getByRole('log', { name: 'Agent conversation' });
  async function send(message: string) {
    await page.getByRole('textbox', { name: 'Message' }).fill(message);
    await page.getByRole('button', { name: 'Send message', exact: true }).click();
    await page.getByLabel('Arguments').filter({ hasText: message }).waitFor();
  }

  await send('Run Echo with approval');
  await page.getByRole('button', { name: 'Allow once' }).click();
  await log.getByText(/"echo":"Run Echo with approval"/).waitFor();
  await send('Run Echo with denial');
  await page.getByRole('button', { name: 'Deny' }).click();
  await log.getByText(/Tool call denied/).waitFor();
  await send('Run Echo and stop');
  await page.getByRole('button', { name: 'Stop response' }).click();
  await log.getByText('Response stopped.', { exact: true }).waitFor();
  await send('Run Echo again');
  await page.getByRole('button', { name: 'Allow once' }).click();
  await log.getByText(/"echo":"Run Echo again"/).waitFor();
});

test('Files restores each conversation’s visibility and workspace state after restart', { timeout: 35_000 }, async (context) => {
  const projectId = randomUUID();
  const sessionId = randomUUID();
  const secondId = randomUUID();
  const { page, relaunch } = await launchWorkbench(context, false, false, {
    prepareProfile: filesProfile(projectId, sessionId, secondId),
  });
  await openThread(page, 'Files conversation', 'saved draft');
  await openFiles(page);
  const closePane = (target: typeof page) => target.getByRole('button', { name: 'Collapse right sidebar' });
  const expandPane = (target: typeof page) => target.getByRole('button', { name: 'Expand right sidebar' });
  const paneDivider = (target: typeof page) => target.getByRole('separator', { name: 'Resize right sidebar' });
  const paneWidth = (target: typeof page) => paneDivider(target).getAttribute('aria-valuetext').then((text) => parseInt(text!, 10));
  const defaultPaneWidth = await paneWidth(page);
  const paneHandle = await paneDivider(page).boundingBox();
  assert.ok(paneHandle);
  const paneHandleX = paneHandle.x + paneHandle.width / 2;
  const paneHandleY = paneHandle.y + paneHandle.height / 2;
  await page.mouse.move(paneHandleX, paneHandleY);
  await page.mouse.down();
  await page.mouse.move(paneHandleX - 56, paneHandleY, { steps: 5 });
  const firstPaneWidth = await paneWidth(page);
  assert.equal(firstPaneWidth, defaultPaneWidth + 56);
  await page.mouse.up();
  await closePane(page).press('Enter');
  await expandPane(page).press('Enter');
  assert.equal(await paneWidth(page), firstPaneWidth);
  const tree = page.getByRole('tree', { name: 'Workspace file tree' });
  const folder = (name: string) => tree.getByRole('treeitem', { name, exact: true });
  await folder('source').press('ArrowRight');
  await folder('src').press('ArrowRight');
  await folder('nested').press('ArrowRight');
  await folder('notes').press('ArrowRight');
  await folder('notes').and(tree.locator('[aria-expanded="true"]')).waitFor();
  await folder('notes').press('ArrowLeft');
  await folder('draft.txt').press('Enter');
  const preview = page.getByLabel('Selected file preview');
  await preview.getByText('The last file I opened').waitFor();
  const previewBounds = await preview.boundingBox();
  const treeBounds = await tree.boundingBox();
  // Even a narrow pane keeps the tree to the right of the file, both below the file header.
  assert.ok(previewBounds && treeBounds && previewBounds.x < treeBounds.x && Math.abs(previewBounds.y - treeBounds.y) < 60);
  const headingBounds = await sidePane(page).getByRole('heading', { level: 2 }).boundingBox();
  assert.ok(headingBounds && headingBounds.y + headingBounds.height <= treeBounds.y);
  const divider = page.getByRole('separator', { name: 'Resize file preview and tree', exact: true });
  const initialWidth = Number(await divider.getAttribute('aria-valuenow'));
  const handle = await divider.boundingBox();
  assert.ok(handle);
  await page.mouse.move(handle.x + handle.width / 2, handle.y + handle.height / 2);
  await page.mouse.down();
  await page.mouse.move(handle.x + handle.width / 2 - 30, handle.y + handle.height / 2, { steps: 6 });
  await page.mouse.up();
  const draggedWidth = Number(await divider.getAttribute('aria-valuenow'));
  assert.ok(draggedWidth < initialWidth);
  await divider.press('ArrowRight');
  const previewWidth = Number(await divider.getAttribute('aria-valuenow'));
  assert.ok(previewWidth > draggedWidth && previewWidth < initialWidth);
  await tree.evaluate((element) => { element.parentElement!.scrollTop = 120; });
  await preview.evaluate((element) => {
    element.scrollTop = 180;
    element.scrollLeft = 45;
  });
  const readState = (target: typeof page) => target.evaluate(async (id) => {
    const snapshot = await (window as unknown as { yokai: DesktopApi }).yokai.agentSnapshot(undefined);
    return snapshot.ok ? snapshot.value.sessions.find((entry) => entry.id === id)?.filesPane : undefined;
  }, sessionId);
  let saved = await readState(page);
  for (let attempt = 0; attempt < 50 && (saved?.treeScroll?.top !== 120 || saved.file?.scroll?.top !== 180); attempt++) {
    await delay(20);
    saved = await readState(page);
  }
  assert.ok(saved?.file);
  assert.ok(saved.file.path.endsWith(path.join('nested', 'draft.txt')));
  assert.deepEqual(saved.expanded.map((folder) => path.basename(folder)), ['source', 'src', 'nested']);
  assert.deepEqual(saved.treeScroll, { top: 120, left: 0 });
  assert.deepEqual(saved.file.scroll, { top: 180, left: 45 });
  assert.ok(saved.treeWidthPercent && Math.abs(saved.treeWidthPercent - (100 - previewWidth)) <= 1);
  assert.equal(saved.open, true);
  assert.equal(saved.width, firstPaneWidth);
  await openThread(page, 'Another conversation', 'independent workspace');
  await openFiles(page);
  assert.equal(await paneWidth(page), defaultPaneWidth);
  await paneDivider(page).press('ArrowLeft');
  const secondPaneWidth = await paneWidth(page);
  assert.ok(secondPaneWidth > defaultPaneWidth && secondPaneWidth < firstPaneWidth);
  await closePane(page).press('Enter');
  await expandPane(page).waitFor();
  const restored = await relaunch();
  await openThread(restored, 'Files conversation', 'saved draft');
  const restoredPreview = restored.getByLabel('Selected file preview');
  await restoredPreview.getByText('The last file I opened').waitFor();
  assert.ok(Math.abs(await paneWidth(restored) - firstPaneWidth) < 0.5);
  assert.ok(Math.abs(((await restored.locator('#home-utility').boundingBox())?.width ?? 0) - firstPaneWidth) < 0.5);
  const restoredTree = restored.getByRole('tree', { name: 'Workspace file tree' });
  const restoredDivider = restored.getByRole('separator', { name: 'Resize file preview and tree', exact: true });
  assert.ok(Math.abs(Number(await restoredDivider.getAttribute('aria-valuenow')) - previewWidth) <= 1);
  assert.equal(await restoredTree.evaluate((element) => element.parentElement!.scrollTop), 120);
  assert.deepEqual(await restoredPreview.evaluate((element) => ({
    top: element.scrollTop, left: element.scrollLeft,
  })), { top: 180, left: 45 });
  assert.equal(await restoredTree.getByRole('treeitem', { name: 'draft.txt', exact: true }).getAttribute('aria-selected'), 'true');
  for (const name of ['source', 'src', 'nested']) {
    assert.equal(await restoredTree.getByRole('treeitem', { name, exact: true }).getAttribute('aria-expanded'), 'true');
  }
  assert.equal(await restoredTree.getByRole('treeitem', { name: 'notes', exact: true }).getAttribute('aria-expanded'), 'false');
  await openThread(restored, 'Another conversation', 'independent workspace');
  await expandPane(restored).waitFor();
  assert.equal(await restoredTree.count(), 0);
  await expandPane(restored).press('Enter');
  await sidePane(restored).getByRole('tab', { name: 'Files', exact: true }).waitFor();
  assert.equal(await paneWidth(restored), secondPaneWidth);
  await restoredTree.getByRole('treeitem', { name: 'source', exact: true }).waitFor();
  assert.equal(await restoredTree.getByRole('treeitem', { name: 'source', exact: true }).getAttribute('aria-expanded'), 'false');
  assert.equal(await restored.getByLabel('Selected file preview').count(), 0);
});

test('the side pane opens tabs on request and keeps them per thread', { timeout: 35_000 }, async (context) => {
  const [projectId, sessionId, secondId] = [randomUUID(), randomUUID(), randomUUID()];
  const { page, relaunch } = await launchWorkbench(context, false, false, {
    prepareProfile: filesProfile(projectId, sessionId, secondId),
  });
  const pane = sidePane(page);
  await openThread(page, 'Files conversation', 'saved draft');
  await pane.getByRole('button', { name: 'Files', exact: true }).waitFor();
  assert.equal(await pane.getByRole('tab').count(), 0);
  await pane.getByRole('button', { name: 'Files', exact: true }).press('Enter');
  await pane.getByRole('tab', { name: 'Files', exact: true }).waitFor();
  const tree = pane.getByRole('tree', { name: 'Workspace file tree' });
  for (const folder of ['source', 'src', 'nested']) await tree.getByRole('treeitem', { name: folder, exact: true }).press('ArrowRight');
  await tree.getByRole('treeitem', { name: 'draft.txt', exact: true }).press('Enter');
  await pane.getByRole('tab', { name: 'draft.txt' }).waitFor();

  await openThread(page, 'Another conversation', 'independent workspace');
  await pane.getByRole('button', { name: 'Files', exact: true }).waitFor();
  assert.equal(await pane.getByRole('tab').count(), 0);
  await openThread(page, 'Files conversation', 'saved draft');
  await pane.getByRole('tab', { name: 'draft.txt' }).press('Backspace');
  await pane.getByRole('button', { name: 'Files', exact: true }).waitFor();
  assert.equal(await pane.getByRole('tab').count(), 0);
  await pane.getByRole('button', { name: 'Add to the side pane' }).click();
  await page.getByRole('menuitem', { name: 'Files' }).click();
  await pane.getByText('The last file I opened').waitFor();

  const restored = await relaunch();
  await openThread(restored, 'Files conversation', 'saved draft');
  const tab = sidePane(restored).getByRole('tab', { name: 'draft.txt' });
  await tab.waitFor();
  assert.equal(await tab.getAttribute('aria-selected'), 'true');
  await tab.locator('[data-close]').click();
  await sidePane(restored).getByRole('button', { name: 'Files', exact: true }).waitFor();
  assert.equal(await sidePane(restored).getByRole('tab').count(), 0);
});

test('a thread has a terminal that runs its shell in the project folder', { timeout: 60_000, skip: process.platform === 'win32' }, async (context) => {
  const [projectId, sessionId, secondId] = [randomUUID(), randomUUID(), randomUUID()];
  const { page, relaunch } = await launchWorkbench(context, false, false, {
    terminal: true, prepareProfile: filesProfile(projectId, sessionId, secondId),
  });
  const blocked: string[] = [];
  page.on('console', (message) => { if (message.text().includes('Content Security Policy')) blocked.push(message.text()); });
  const toggle = process.platform === 'darwin' ? 'Meta+j' : 'Control+j';
  const inTerminal = () => page.evaluate(() => Boolean(document.activeElement?.closest('[data-terminal]')));
  const shows = (text: string, within: Page = page) => sidePane(within).locator('.xterm-rows').filter({ hasText: text }).waitFor();
  async function type(command: string) {
    await page.keyboard.type(command);
    await page.keyboard.press('Enter');
  }

  await openThread(page, 'Files conversation', 'saved draft');
  const pane = sidePane(page);
  await pane.getByRole('button', { name: 'Terminal', exact: true }).waitFor();
  // The app's own load already reports blocked inline styles; the terminal must add none.
  await page.waitForTimeout(500);
  blocked.length = 0;
  await page.keyboard.press(toggle);
  await pane.getByRole('tab', { name: 'Terminal', exact: true }).waitFor();
  await shows('$');
  assert.equal(await inTerminal(), true);
  await type('echo yokai-$((6*7)); basename "$PWD"');
  await shows('yokai-42');
  await shows('source');
  await type("printf '\\033[32mGREEN\\033[0m\\n'");
  const green = pane.locator('.xterm-rows span', { hasText: /^GREEN$/ });
  await green.waitFor();
  assert.equal(await green.evaluate((element) => getComputedStyle(element).color), 'rgb(166, 227, 161)');
  assert.deepEqual(blocked, []);

  await page.keyboard.press(toggle);
  assert.equal(await inTerminal(), false);
  assert.equal(await page.evaluate(() => document.activeElement?.getAttribute('aria-label')), 'Message');
  await page.keyboard.press(toggle);
  assert.equal(await inTerminal(), true);

  // The shell goes on while another thread is read.
  await type('sleep 0.6; echo later-$((1+1))');
  await openThread(page, 'Another conversation', 'independent workspace');
  await pane.getByRole('button', { name: 'Terminal', exact: true }).waitFor();
  assert.equal(await pane.getByRole('tab').count(), 0);
  await page.waitForTimeout(900);
  await openThread(page, 'Files conversation', 'saved draft');
  await shows('later-2');
  await shows('yokai-42');

  await pane.getByRole('button', { name: 'Add to the side pane' }).click();
  await page.getByRole('menuitem', { name: 'Terminal' }).click();
  const second = pane.getByRole('tab', { name: 'Terminal 2' });
  await second.waitFor();
  // The number stays in view when a narrow pane cuts the name short.
  const number = second.getByText('2', { exact: true });
  assert.equal(await number.evaluate((element) => element.scrollWidth <= element.clientWidth && element.getBoundingClientRect().width > 0), true);
  await shows('$');
  await page.waitForFunction(() => Boolean(document.activeElement?.closest('[data-terminal="terminal-2"]')));
  await type('exit 3');
  await pane.getByText('The shell exited with code 3.').waitFor();
  await pane.getByRole('button', { name: 'Restart' }).click();
  await pane.getByText('The shell exited').waitFor({ state: 'detached' });
  await shows('$');

  // A running program is not ended without asking.
  await pane.getByRole('textbox').focus();
  await type('sleep 30');
  await page.waitForTimeout(400);
  await second.locator('[data-close]').click();
  const confirm = page.getByRole('dialog', { name: 'Close terminal?' });
  await confirm.getByRole('button', { name: 'Cancel' }).click();
  await second.waitFor();
  await second.locator('[data-close]').click();
  await confirm.getByRole('button', { name: 'Close terminal' }).click();
  await second.waitFor({ state: 'detached' });

  // After a restart of the app the tab is back with a new shell.
  const restored = await relaunch();
  await openThread(restored, 'Files conversation', 'saved draft');
  await sidePane(restored).getByRole('tab', { name: 'Terminal', exact: true }).waitFor();
  await shows('$', restored);
  assert.equal(await sidePane(restored).locator('.xterm-rows').filter({ hasText: 'yokai-42' }).count(), 0);
  await sidePane(restored).getByRole('tab', { name: 'Terminal', exact: true }).locator('[data-close]').click();
  await sidePane(restored).getByRole('button', { name: 'Terminal', exact: true }).waitFor();
});

test('markdown and HTML files open rendered and toggle to their source', { timeout: 40_000 }, async (context) => {
  const [projectId, sessionId, secondId] = [randomUUID(), randomUUID(), randomUUID()];
  const base = filesProfile(projectId, sessionId, secondId);
  const { page } = await launchWorkbench(context, false, false, {
    prepareProfile: async (profile) => {
      await base(profile);
      await writeFile(path.join(profile, 'source', 'notes', 'readme.md'), '# Rendered title\n\nSome **bold** words.');
      await writeFile(path.join(profile, 'source', 'notes', 'page.html'), '<h1 id="heading">Page heading</h1>');
      await writeFile(path.join(profile, 'source', 'notes', 'other.html'), '<h1>Other heading</h1>');
    },
  });
  const pane = sidePane(page);
  await openThread(page, 'Files conversation', 'saved draft');
  await openFiles(page);
  const tree = pane.getByRole('tree', { name: 'Workspace file tree' });
  for (const folder of ['source', 'notes']) await tree.getByRole('treeitem', { name: folder, exact: true }).press('ArrowRight');
  await tree.getByRole('treeitem', { name: 'readme.md', exact: true }).press('Enter');
  const rendered = pane.getByLabel('Rendered file');
  await rendered.getByRole('heading', { name: 'Rendered title' }).waitFor();
  const view = pane.getByRole('radiogroup', { name: 'File view' });
  await view.getByRole('radio', { name: 'Code' }).click();
  await pane.getByLabel('Selected file preview').getByText('# Rendered title').waitFor();
  assert.equal(await rendered.count(), 0);
  await view.getByRole('radio', { name: 'Preview' }).click();
  await rendered.getByRole('heading', { name: 'Rendered title' }).waitFor();
  await tree.getByRole('treeitem', { name: 'page.html', exact: true }).press('Enter');
  await pane.frameLocator('iframe[title="Rendered file"]').getByRole('heading', { name: 'Page heading' }).waitFor();
  // Another HTML file replaces the page rather than leaving the old one.
  await tree.getByRole('treeitem', { name: 'other.html', exact: true }).press('Enter');
  await pane.frameLocator('iframe[title="Rendered file"]').getByRole('heading', { name: 'Other heading' }).waitFor();
  // A text file has nothing to switch between.
  await tree.getByRole('treeitem', { name: 'note.txt', exact: true }).press('Enter');
  await pane.getByLabel('Selected file preview').getByText('Another folder').waitFor();
  assert.equal(await view.count(), 0);
});

test('the + button opens another Files tab, each with its own file', { timeout: 40_000 }, async (context) => {
  const [projectId, sessionId, secondId] = [randomUUID(), randomUUID(), randomUUID()];
  const { page, relaunch } = await launchWorkbench(context, false, false, {
    prepareProfile: filesProfile(projectId, sessionId, secondId),
  });
  const pane = sidePane(page);
  const addFiles = async (target: Page) => {
    await sidePane(target).getByRole('button', { name: 'Add to the side pane' }).click();
    await target.getByRole('menuitem', { name: 'Files' }).click();
  };
  await openThread(page, 'Files conversation', 'saved draft');
  await openFiles(page);
  const tree = pane.getByRole('tree', { name: 'Workspace file tree' });
  for (const folder of ['source', 'src', 'nested', 'notes']) await tree.getByRole('treeitem', { name: folder, exact: true }).press('ArrowRight');
  await tree.getByRole('treeitem', { name: 'draft.txt', exact: true }).press('Enter');
  await pane.getByRole('tab', { name: 'draft.txt' }).waitFor();

  await addFiles(page);
  await pane.getByRole('tab', { name: 'Files', exact: true }).and(page.locator('[aria-selected="true"]')).waitFor();
  await pane.getByText('Choose a file from the tree to preview it.').waitFor();
  // The tree is shared, so it stays as it was.
  await tree.getByRole('treeitem', { name: 'note.txt', exact: true }).press('Enter');
  const preview = pane.getByLabel('Selected file preview');
  await preview.getByText('Another folder').waitFor();
  assert.equal(await pane.getByRole('tab').count(), 2);
  // Tab names are never cut short: the strip scrolls, and keeps the chosen tab in view.
  const [paneBounds, chosenBounds] = [await pane.boundingBox(), await pane.getByRole('tab', { name: 'note.txt' }).boundingBox()];
  assert.ok(paneBounds && chosenBounds && chosenBounds.x >= paneBounds.x && chosenBounds.x + chosenBounds.width <= paneBounds.x + paneBounds.width + 1);
  await pane.getByRole('tab', { name: 'draft.txt' }).click();
  await preview.getByText('The last file I opened').waitFor();
  await pane.getByRole('tab', { name: 'note.txt' }).click();
  await preview.getByText('Another folder').waitFor();

  const restored = await relaunch();
  const after = sidePane(restored);
  await openThread(restored, 'Files conversation', 'saved draft');
  await after.getByRole('tab', { name: 'note.txt' }).waitFor();
  await after.getByLabel('Selected file preview').getByText('Another folder').waitFor();
  await after.getByRole('tab', { name: 'draft.txt' }).click();
  await after.getByLabel('Selected file preview').getByText('The last file I opened').waitFor();
  // Closing one of two forgets its file, so the next new tab starts empty.
  await after.getByRole('tab', { name: 'draft.txt' }).press('Backspace');
  await after.getByLabel('Selected file preview').getByText('Another folder').waitFor();
  await addFiles(restored);
  await after.getByText('Choose a file from the tree to preview it.').waitFor();
  assert.equal(await after.getByRole('tab', { name: 'draft.txt' }).count(), 0);
  assert.equal(await after.getByRole('tab').count(), 2);
});

test('Files shows the file beside a tree that can be hidden', { timeout: 40_000 }, async (context) => {
  const [projectId, sessionId, secondId] = [randomUUID(), randomUUID(), randomUUID()];
  const { application, page, relaunch } = await launchWorkbench(context, false, false, {
    prepareProfile: filesProfile(projectId, sessionId, secondId),
  });
  await application.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0]?.setContentSize(1280, 800));
  const widen = async (target: Page) => {
    await sidePane(target).getByRole('button', { name: 'Full view' }).click();
    await sidePane(target).getByRole('button', { name: 'Exit full view' }).waitFor();
  };
  await openThread(page, 'Files conversation', 'saved draft');
  await openFiles(page);
  await widen(page);
  const pane = sidePane(page);
  const tree = pane.getByRole('tree', { name: 'Workspace file tree' });
  for (const folder of ['source', 'notes']) await tree.getByRole('treeitem', { name: folder, exact: true }).press('ArrowRight');
  await tree.getByRole('treeitem', { name: 'note.txt', exact: true }).press('Enter');
  const preview = pane.getByLabel('Selected file preview');
  await preview.getByText('Another folder').waitFor();
  const [previewBounds, treeBounds] = [await preview.boundingBox(), await tree.boundingBox()];
  assert.ok(previewBounds && treeBounds);
  assert.ok(previewBounds.x < treeBounds.x && Math.abs(previewBounds.y - treeBounds.y) < 60);
  // The box above the tree finds a file anywhere below, and picking it shows it in the tree.
  const searchBox = pane.getByRole('searchbox', { name: 'Search files' });
  await searchBox.fill('draft');
  const results = pane.getByRole('list', { name: 'Matching files' });
  await results.getByRole('button', { name: 'src/nested/draft.txt' }).waitFor();
  assert.equal(await tree.isVisible(), false);
  await searchBox.fill('nothing-like-this');
  await pane.getByText('No matching files.').waitFor();
  await searchBox.press('Escape');
  await tree.waitFor();
  assert.equal(await searchBox.inputValue(), '');
  // Escape cleared the search and left the full view as it was.
  await pane.getByRole('button', { name: 'Exit full view' }).waitFor();
  await searchBox.fill('draft');
  await results.getByRole('button', { name: 'src/nested/draft.txt' }).waitFor();
  await searchBox.press('Enter');
  await preview.getByText('The last file I opened').waitFor();
  const found = tree.getByRole('treeitem', { name: 'draft.txt', exact: true });
  await found.waitFor();
  assert.equal(await found.getAttribute('aria-selected'), 'true');
  await tree.getByRole('treeitem', { name: 'note.txt', exact: true }).press('Enter');
  await preview.getByText('Another folder').waitFor();
  // Files and folders carry their type's Catppuccin icon in the tree, the tab and the header.
  const icon = (within: Locator) => within.locator('[data-file-icon]').first().getAttribute('data-file-icon');
  const row = (name: string) => tree.getByRole('treeitem', { name, exact: true }).locator('[data-slot="tree-label"]').first();
  assert.equal(await icon(row('source')), 'folder-src-open');
  // Picking the search result opened the folders down to it.
  assert.equal(await icon(row('src')), 'folder-src-open');
  assert.equal(await icon(row('note.txt')), 'text');
  const header = pane.getByRole('heading', { level: 2 });
  assert.equal(await icon(pane.getByRole('tab', { name: 'note.txt' })), 'text');
  assert.equal(await icon(header), 'text');
  assert.match(await header.innerText(), /note\.txt\s+notes/);
  await pane.getByRole('button', { name: 'Copy path' }).waitFor();

  await pane.getByRole('button', { name: 'Hide file tree' }).press('Enter');
  // A hidden tree is collapsed to nothing and takes no focus; it stays mounted to keep its place.
  const collapsed = (target: Page) => sidePane(target).locator('[data-slot="resizable-panel"][data-collapsed][inert] [role="tree"]');
  await collapsed(page).waitFor({ state: 'attached' });
  const wide = await preview.boundingBox();
  assert.ok(wide && wide.width > previewBounds.width);
  const hidden = (target: Page, id: string) => target.evaluate(async (threadId) => {
    const snapshot = await (window as unknown as { yokai: DesktopApi }).yokai.agentSnapshot(undefined);
    return snapshot.ok ? snapshot.value.sessions.find((entry) => entry.id === threadId)?.filesPane?.treeHidden : undefined;
  }, id);
  await pane.getByRole('button', { name: 'Exit full view' }).click();
  await openThread(page, 'Another conversation', 'independent workspace');
  await openFiles(page);
  await pane.getByRole('button', { name: 'Hide file tree' }).click();
  for (let attempt = 0; attempt < 50 && !await hidden(page, secondId); attempt++) await delay(20);

  const restored = await relaunch();
  const restoredPane = sidePane(restored);
  await openThread(restored, 'Another conversation', 'independent workspace');
  await restoredPane.getByRole('button', { name: 'Show file tree' }).waitFor();
  await openThread(restored, 'Files conversation', 'saved draft');
  await restoredPane.getByLabel('Selected file preview').getByText('Another folder').waitFor();
  const restoredTree = restoredPane.getByRole('tree', { name: 'Workspace file tree' });
  await collapsed(restored).waitFor({ state: 'attached' });
  await restoredPane.getByRole('button', { name: 'Show file tree' }).press('Enter');
  await collapsed(restored).waitFor({ state: 'detached' });
  assert.equal(await restoredTree.getByRole('treeitem', { name: 'notes', exact: true }).getAttribute('aria-expanded'), 'true');
});

test('Changes reviews what the last turn edited and what is not committed', { timeout: 60_000 }, async (context) => {
  const [projectId, sessionId, secondId] = [randomUUID(), randomUUID(), randomUUID()];
  let root = '';
  const { application, page, relaunch } = await launchWorkbench(context, false, false, {
    prepareProfile: async (profile) => {
      await filesProfile(projectId, sessionId, secondId)(profile);
      root = path.join(profile, 'source');
      const git = (...args: string[]) => execFileSync('git', ['-C', root, '-c', 'user.name=Test', '-c', 'user.email=test@example.invalid',
        '-c', 'commit.gpgsign=false', ...args], { stdio: 'ignore' });
      git('init', '--quiet', '--initial-branch=main');
      git('config', 'user.name', 'Test');
      git('config', 'user.email', 'test@example.invalid');
      git('config', 'commit.gpgsign', 'false');
      git('add', '.');
      git('commit', '--quiet', '-m', 'first');
      await writeFile(path.join(root, 'notes', 'note.txt'), 'Another folder, changed');
      await writeFile(path.join(root, 'notes', 'new.txt'), 'A new note');
    },
  });
  await application.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0]?.setContentSize(1280, 800));
  await openThread(page, 'Files conversation', 'saved draft');
  const pane = sidePane(page);
  await pane.getByRole('button', { name: 'Changes', exact: true }).click();
  const tab = pane.getByRole('tab', { name: 'Changes', exact: true });
  await tab.waitFor();
  await pane.getByRole('button', { name: 'Full view', exact: true }).click();
  await pane.getByText('The last turn edited no files').waitFor();

  const show = async (within: typeof pane, name: string) => {
    await within.getByRole('tab', { name: new RegExp(`^${name}`) }).click();
  };
  // A narrow pane has Refresh in the View options menu instead of the bar.
  const refresh = async (within: typeof pane, window: typeof page) => {
    const button = within.getByRole('button', { name: 'Refresh changes' });
    if (await button.count()) return button.click();
    await within.getByRole('button', { name: 'View options', exact: true }).click();
    await window.getByRole('menuitem', { name: 'Refresh changes', exact: true }).click();
  };
  const fileMenu = async (name: string, item: string, role: 'menuitem' | 'menuitemcheckbox' = 'menuitem') => {
    await pane.getByRole('button', { name: `Actions for ${name}` }).click();
    await page.getByRole(role, { name: item, exact: true }).click();
  };
  await show(pane, 'Uncommitted');
  const list = pane.getByRole('navigation', { name: 'Files changed' });
  // The tree fills its panel, and a folder still closes while the files are filtered.
  const tree = list.getByRole('tree', { name: 'Changed file tree' });
  await tree.waitFor();
  assert.ok((await list.boundingBox())!.width - (await tree.boundingBox())!.width <= 16);
  await pane.getByRole('searchbox', { name: 'Filter files' }).fill('new');
  await tree.getByText('notes', { exact: true }).click();
  await tree.getByText('new.txt').waitFor({ state: 'hidden' });
  await pane.getByRole('searchbox', { name: 'Filter files' }).fill('');
  await tree.getByText('note.txt').waitFor();
  await pane.getByRole('button', { name: 'View options', exact: true }).click();
  await page.getByRole('menuitemcheckbox', { name: 'List', exact: true }).click();
  await list.getByRole('button', { name: /new\.txt/ }).waitFor();
  assert.deepEqual(await list.getByRole('button').evaluateAll((rows) => rows.map((row) => row.getAttribute('aria-label'))),
    ['notes/new.txt, added', 'notes/note.txt, modified']);
  await pane.getByText('0/2 viewed').waitFor();
  assert.equal(await list.locator('[data-file-icon="text"]').count(), 2);
  await pane.getByRole('region', { name: 'Changes to notes/new.txt' }).getByText('A new note').waitFor();
  const diff = pane.getByRole('region', { name: 'Changes to notes/note.txt' });
  await diff.getByText('Another folder, changed').waitFor();
  // The list sits to the right of the diffs.
  const [diffBounds, listBounds] = [await diff.boundingBox(), await list.boundingBox()];
  assert.ok(diffBounds && listBounds && diffBounds.x < listBounds.x);
  // A file Git has never seen is left out of the commit until it is included.
  assert.equal(await pane.getByRole('checkbox', { name: 'Include notes/new.txt in the commit' }).getAttribute('aria-checked'), 'false');
  assert.equal(await pane.getByRole('checkbox', { name: 'Include notes/note.txt in the commit' }).getAttribute('aria-checked'), 'true');

  await pane.locator('[data-file$="notes/note.txt"]').getByRole('button', { name: 'Viewed', exact: true }).click();
  await pane.getByText('1/2 viewed').waitFor();
  await diff.waitFor({ state: 'detached' });
  // A further edit makes the file unviewed again.
  await writeFile(path.join(root, 'notes', 'note.txt'), 'Another folder, changed twice');
  await refresh(pane, page);
  await pane.getByText('0/2 viewed').waitFor();
  await pane.locator('[data-file$="notes/note.txt"]').getByRole('button', { name: 'Viewed', exact: true }).click();
  await pane.getByText('1/2 viewed').waitFor();

  await pane.getByRole('button', { name: 'Hide file list' }).click();
  await pane.getByRole('button', { name: 'Show file list' }).waitFor();
  await fileMenu('notes/note.txt', 'Open in Files');
  await pane.getByRole('tab', { name: 'note.txt' }).waitFor();
  await pane.getByLabel('Selected file preview').getByText('Another folder, changed twice').waitFor();

  const restored = await relaunch();
  await openThread(restored, 'Files conversation', 'saved draft');
  const after = sidePane(restored);
  await after.getByRole('tab', { name: 'Changes', exact: true }).click();
  await after.getByRole('button', { name: 'Show file list' }).click();
  await after.getByRole('tab', { name: /^Uncommitted/ }).and(restored.locator('[aria-selected="true"]')).waitFor();
  await after.getByText('1/2 viewed').waitFor();
  // Changes opens once.
  await after.getByRole('button', { name: 'Add to the side pane' }).click();
  await restored.getByRole('menuitem', { name: 'Changes' }).click();
  assert.equal(await after.getByRole('tab', { name: 'Changes', exact: true }).count(), 1);

  // The docked pane is too narrow for two columns, so the list takes the diffs' place until a file is chosen.
  const newFile = after.getByRole('region', { name: 'Changes to notes/new.txt' });
  assert.equal(await newFile.count(), 0);
  await after.getByRole('navigation', { name: 'Files changed' }).getByRole('button', { name: 'notes/new.txt, added' }).click();
  await newFile.getByText('A new note').waitFor();
  await show(after, 'Last turn');
  await restored.getByRole('combobox', { name: 'Scenario' }).click();
  await restored.getByRole('option', { name: 'Tool activity', exact: true }).click();
  await restored.getByRole('textbox', { name: 'Message' }).fill('edit something');
  await restored.getByRole('button', { name: 'Send message' }).click();
  const sample = after.getByRole('region', { name: 'Changes to sample.test.ts' });
  await sample.getByText('const dir = await makeTempDir();').waitFor();
  // Both sides of a diff are highlighted as the file's language.
  assert.equal(await sample.locator('.hljs-keyword').filter({ hasText: 'const' }).count(), 3);

  // The mock turn waits for an answer, and switching waits for the turn.
  await restored.getByRole('button', { name: 'Allow once' }).click();
  await show(after, 'Uncommitted');
  await after.getByRole('checkbox', { name: 'Include notes/new.txt in the commit' }).click();
  await after.getByRole('button', { name: 'Commit', exact: true }).click();
  const dialog = restored.getByRole('dialog', { name: 'Commit changes' });
  await dialog.getByRole('button', { name: 'Write message' }).click();
  await dialog.getByRole('alert').filter({ hasText: 'could not write a commit message' }).waitFor();
  await dialog.getByRole('textbox', { name: 'Message, optional' }).fill('Add a note');
  await dialog.getByRole('button', { name: 'Commit', exact: true }).click();
  // Local Git hooks may run longer than the default five-second UI timeout.
  await after.getByText('Everything is committed').waitFor({ timeout: 20_000 });
  const read = (...args: string[]) => execFileSync('git', ['-C', root, ...args], { encoding: 'utf8' }).trim();
  assert.equal(read('log', '--format=%s', '-1'), 'Add a note');

  await restored.getByRole('button', { name: 'Branch main', exact: true }).first().click();
  await restored.getByRole('combobox', { name: 'Find or create a branch' }).fill('feature/note');
  await restored.getByRole('option', { name: /Create/ }).click();
  await restored.getByRole('button', { name: 'Branch feature/note' }).first().waitFor();
  assert.equal(read('symbolic-ref', '--short', 'HEAD'), 'feature/note');

  await show(after, 'Commits');
  await after.getByRole('list', { name: 'Commits' }).getByText('Add a note').waitFor();

  await rm(path.join(root, '.git'), { recursive: true });
  await show(after, 'Uncommitted');
  await refresh(after, restored);
  await after.getByText('Not a Git repository').waitFor();
  await after.getByRole('button', { name: 'Initialize Git' }).click();
  await after.getByRole('button', { name: /^Commit/ }).first().waitFor();
});

test('Summary shows where the thread works and what its last turn did', { timeout: 60_000 }, async (context) => {
  const [projectId, sessionId, secondId] = [randomUUID(), randomUUID(), randomUUID()];
  const { application, page } = await launchWorkbench(context, false, false, {
    prepareProfile: async (profile) => {
      await filesProfile(projectId, sessionId, secondId)(profile);
      const root = path.join(profile, 'source');
      const git = (...args: string[]) => execFileSync('git', ['-C', root, '-c', 'user.name=Test', '-c', 'user.email=test@example.invalid',
        '-c', 'commit.gpgsign=false', ...args], { stdio: 'ignore' });
      git('init', '--quiet');
      git('add', '.');
      git('commit', '--quiet', '-m', 'first');
      git('checkout', '--quiet', '-b', 'summary-work');
      await writeFile(path.join(root, 'notes', 'new.txt'), 'A new note');
    },
  });
  await application.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0]?.setContentSize(1280, 800));
  await openThread(page, 'Files conversation', 'saved draft');
  await page.getByRole('button', { name: 'Collapse right sidebar', exact: true }).click();
  const toggle = page.getByRole('button', { name: 'Summary', exact: true });
  assert.equal(await toggle.getAttribute('aria-expanded'), 'false');
  await toggle.click();
  const card = page.getByRole('region', { name: 'Summary', exact: true });
  const folders = card.getByRole('list', { name: 'Folders' });
  await folders.getByText('summary-work', { exact: true }).waitFor();
  assert.equal(await folders.getByRole('listitem').count(), 1);
  await card.getByText('Mock', { exact: true }).waitFor();
  await card.getByText('1 file not committed').waitFor();
  // With the right sidebar shut there is room, so the chat moves over and the card covers none of it.
  const [composer, bounds] = [await page.getByRole('textbox', { name: 'Message' }).boundingBox(), await card.boundingBox()];
  assert.ok(composer && bounds && composer.x + composer.width <= bounds.x);

  await page.getByRole('combobox', { name: 'Scenario' }).click();
  await page.getByRole('option', { name: 'Tool activity', exact: true }).click();
  await page.getByRole('textbox', { name: 'Message' }).fill('edit something');
  await page.getByRole('button', { name: 'Send message' }).click();
  // Waiting on an answer puts a dot on the button; the answer itself stays in the chat.
  await page.getByRole('button', { name: 'Summary, waiting for you', exact: true }).waitFor();
  assert.equal(await card.getByRole('button', { name: 'Allow once' }).count(), 0);
  await page.getByRole('button', { name: 'Allow once' }).click();
  const progress = card.getByRole('region', { name: 'Progress' });
  await progress.getByText('All steps done').waitFor();
  await progress.getByText('2 of 2 done').waitFor();
  await progress.getByText('Finished').waitFor();
  // Every row hangs on one grid: its icon in one column and its text in the next.
  const columns = await card.locator('[data-row]').evaluateAll((rows) => rows.map((row) => {
    const [icon, text] = [row.querySelector('[data-row-icon]'), row.querySelector('[data-row-text]')];
    return [Math.round(icon!.getBoundingClientRect().left), Math.round(text!.getBoundingClientRect().left)].join(':');
  }));
  assert.ok(columns.length > 3);
  assert.deepEqual([...new Set(columns)], [columns[0]]);
  // Section labels start where the icons do.
  const labels = await card.getByRole('heading', { level: 3 }).evaluateAll((all) => all.map((label) =>
    Math.round(label.firstElementChild!.getBoundingClientRect().left)));
  assert.deepEqual([...new Set(labels)], [Number(columns[0]!.split(':')[0])]);
  const changes = card.getByRole('region', { name: 'Changes', exact: false });
  await changes.getByRole('button', { name: /sample\.test\.ts/ }).waitFor();
  assert.match(await changes.getByRole('heading').textContent() ?? '', /Changes\s*\+2\s*−1/);
  // The file it read is the one it changed, so it is not listed again as a source.
  assert.equal(await card.getByRole('region', { name: 'Sources' }).count(), 0);

  await changes.getByRole('button', { name: /^Review/ }).click();
  const pane = sidePane(page);
  await pane.getByRole('tab', { name: 'Changes', exact: true }).and(page.locator('[aria-selected="true"]')).waitFor();
  await pane.getByRole('tab', { name: /^Uncommitted/ }).and(page.locator('[aria-selected="true"]')).waitFor();
  await pane.getByRole('button', { name: 'notes/new.txt, added' }).waitFor();

  // Escape closes it and gives focus back to its button.
  await changes.getByRole('button', { name: /sample\.test\.ts/ }).focus();
  await page.keyboard.press('Escape');
  await card.waitFor({ state: 'detached' });
  await page.waitForFunction(() => document.activeElement?.id === 'thread-summary-toggle');
});

test('Codex tool calls read as short rows with their output and formatted reasoning', { timeout: 40_000 }, async (context) => {
  const { application, page, workspace } = await launchWorkbench(context, false, true);
  await application.evaluate(({ dialog }, folder) => {
    dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [folder] });
  }, workspace);
  await page.getByRole('button', { name: 'New thread', exact: true }).and(page.locator(':enabled')).press('Enter');
  await page.getByRole('textbox', { name: 'Message' }).fill('codex tools');
  await page.getByRole('button', { name: 'Send message' }).click();
  const log = page.getByRole('log', { name: 'Agent conversation' });
  await log.locator('[data-turn-summary]').click();
  const tools = log.getByRole('region', { name: 'Tool calls' });

  await tools.getByRole('button', { name: /^List files in src/ }).or(tools.getByText('List files in src', { exact: true })).first().waitFor();
  assert.equal(await tools.getByText('exec_command').count(), 0);
  const reasoning = tools.locator('strong', { hasText: 'Checking hidden symlinks' });
  await reasoning.waitFor();
  assert.equal(await tools.getByText('**', { exact: false }).count(), 0);

  await tools.getByRole('button', { name: /pnpm test/ }).press('Enter');
  assert.equal((await tools.getByLabel('Command output', { exact: true }).textContent())?.trim(),
    'line 1 of pnpm test\nline 2 of pnpm test');
  await tools.getByRole('button', { name: /^Search for 'alpha'/ }).press('Enter');
  await tools.getByLabel('Output', { exact: true }).getByText('src/a.ts:1:alpha').waitFor();
});

test('desktop can pick a catalog model before the first Grok ACP thread', { timeout: 40_000 }, async (context) => {
  const { application, page, workspace, relaunch } = await launchWorkbench(context, true);
  const resultPath = path.join(workspace, 'src', 'nested', 'result.ts');
  const samplePath = path.join(workspace, 'sample.txt');
  const outsidePath = path.join(workspace, '..', 'outside.txt');
  await mkdir(path.dirname(resultPath), { recursive: true });
  await mkdir(path.join(workspace, 'notes'));
  await Promise.all([
    writeFile(resultPath, Array.from({ length: 100 }, (_, index) => `const result${index + 1} = "Result line ${index + 1}";`).join('\n')),
    writeFile(samplePath, `${Array.from({ length: 8 }, (_, index) => `prefix ${index + 1}\n`).join('')}new\nshared\nnew tail\n${Array.from({ length: 16 }, (_, index) => `context ${index + 1}\n`).join('')}keep\n`),
    writeFile(outsidePath, 'Out-of-scope file contents'),
    writeFile(path.join(workspace, 'notes', 'manual.txt'), 'Opened from the workspace tree'),
  ]);
  await application.evaluate(({ dialog }, folder) => {
    dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [folder] });
  }, workspace);
  const newThread = page.getByRole('button', { name: 'New thread', exact: true });
  await newThread.and(page.locator(':enabled')).press('Enter');
  assert.equal(await page.getByRole('combobox', { name: 'Agent', exact: true }).count(), 0);
  const model = page.getByRole('button', { name: 'Model', exact: true });
  const logo = model.locator('.picker-choice:not([aria-hidden="true"]) img[src*="grok"]');
  await logo.evaluate((image: HTMLImageElement) => image.decode());
  assert.equal(await model.getAttribute('title'), null);
  await model.click();
  await page.getByRole('option', { name: 'Standard', exact: true }).waitFor();
  const fast = page.getByRole('option', { name: 'Fast', exact: true });
  await fast.hover();
  await fast.and(page.locator('[data-highlighted]')).waitFor();
  assert.equal(await fast.evaluate((element) => getComputedStyle(element).outlineStyle), 'none');
  await page.getByRole('option', { name: 'Catalog only', exact: true }).click();
  await model.getByText('Catalog only', { exact: true }).waitFor();
  const message = page.getByRole('textbox', { name: 'Message' });
  const send = page.getByRole('button', { name: 'Send message' });
  const log = page.getByRole('log', { name: 'Agent conversation' });
  await message.fill('approve');
  await send.click();
  await page.getByRole('heading', { name: 'approve', exact: true }).waitFor();
  await model.getByText('Catalog only').waitFor();
  await logo.evaluate((image: HTMLImageElement) => image.decode());
  const approval = page.getByRole('region', { name: 'Approval required' });
  await approval.getByRole('group').filter({ hasText: 'sample.txt' }).first().waitFor();
  const plan = log.getByRole('region', { name: 'Agent plan' });
  assert.equal(await log.locator('[data-live]').count(), 0);
  await page.getByRole('button', { name: 'Allow once' }).click();
  const reply = log.getByText(/Permission outcome: allow-once/);
  await reply.waitFor();
  const activity = log.locator('[data-turn-summary]');
  await activity.waitFor();
  assert.equal(await activity.getAttribute('aria-expanded'), 'false');
  await plan.waitFor({ state: 'hidden' });
  const activityBounds = await activity.boundingBox();
  const replyBounds = await reply.boundingBox();
  assert.ok(activityBounds && replyBounds && activityBounds.y + activityBounds.height <= replyBounds.y);
  await activity.press('Enter');
  await log.getByRole('region', { name: 'Agent plan' }).getByText('Inspect the sample').waitFor();
  assert.equal(await activity.getAttribute('aria-expanded'), 'true');
  const tools = log.getByRole('region', { name: 'Tool calls' });
  const edit = tools.getByRole('button', { name: /^Edit sample\b(?! again).*Completed$/ });
  const command = tools.getByRole('button', { name: /Run check.*echo Check complete.*Completed/ });
  const standaloneRead = tools.getByRole('button', { name: /^Read result\b.*Completed$/ });
  await standaloneRead.waitFor();
  await tools.getByRole('button', { name: /^Read notes\b.*Failed$/ }).waitFor();
  const tool = tools.getByRole('button', { name: /^Read sample\b.*Completed$/ });
  await tool.press('Space');
  await log.getByLabel('Input', { exact: true }).getByText(/sample.txt/).waitFor();
  await log.getByLabel('Output', { exact: true }).getByText(/Contents read/).waitFor();
  await log.getByRole('region', { name: 'Approval decisions' }).getByText('Allowed once', { exact: true }).waitFor();
  await tools.getByText('Fixture private reasoning').waitFor();
  await tool.press('Space');
  await log.getByLabel('Output', { exact: true }).waitFor({ state: 'hidden' });
  await standaloneRead.press('Enter');
  const filePaths = tools.getByRole('list', { name: 'File paths' });
  // Long paths wrap inside their row instead of running past the conversation.
  await filePaths.getByRole('button').nth(1).waitFor();
  assert.deepEqual(await filePaths.getByRole('button').evaluateAll((buttons) => buttons.map((button) => {
    const list = button.closest('ul')!.getBoundingClientRect();
    const text = button.querySelector('code')!.getBoundingClientRect();
    return text.right <= list.right + 1;
  })), [true, true]);
  const pane = page.getByRole('region', { name: 'Files', exact: true });
  // The toggle stays put: opening and closing is one spot to click.
  const corner = (name: string) => page.getByRole('button', { name, exact: true }).boundingBox();
  const collapseAt = await corner('Collapse right sidebar');
  await page.getByRole('button', { name: 'Collapse right sidebar', exact: true }).click();
  assert.deepEqual(await corner('Expand right sidebar'), collapseAt);
  await filePaths.getByRole('button', { name: `${resultPath}:60`, exact: true }).press('Enter');
  await pane.getByText('Line 60', { exact: true }).waitFor();
  const tree = pane.getByRole('tree', { name: 'Workspace file tree' });
  assert.equal(await tree.getByRole('treeitem', { name: 'src', exact: true }).getAttribute('aria-expanded'), 'true');
  assert.equal(await tree.getByRole('treeitem', { name: 'nested', exact: true }).getAttribute('aria-expanded'), 'true');
  assert.equal(await tree.getByRole('treeitem', { name: 'result.ts', exact: true }).getAttribute('aria-selected'), 'true');
  const preview = pane.getByLabel('Selected file preview');
  assert.equal(await preview.locator('mark').textContent(), 'const result60 = "Result line 60";');
  assert.equal(await preview.locator('mark .hljs-keyword').textContent(), 'const');
  assert.equal(await preview.locator('[data-line-numbers] span').textContent(), '60');
  assert.ok(await preview.evaluate((element) => element.scrollTop > 0));
  await filePaths.getByRole('button', { name: outsidePath, exact: true }).press('Enter');
  await pane.getByRole('alert').getByText('This file is outside the thread workspace.').waitFor();
  assert.equal(await pane.getByText('Out-of-scope file contents').count(), 0);
  // The turn has one diff, so a changed file opens its patch in place.
  const changed = log.getByRole('region', { name: 'Changed files' });
  await changed.getByText('1 file changed', { exact: true }).waitFor();
  await changed.getByText('sample.txt', { exact: true }).waitFor();
  await changed.getByRole('button', { name: 'View changes', exact: true }).press('Enter');
  await sidePane(page).getByRole('region', { name: 'Changes', exact: true }).getByText('new tail').first().waitFor();
  await edit.press('Enter');
  const diff = tools.getByLabel(`Changes to ${samplePath}`, { exact: true });
  await diff.waitFor();
  assert.deepEqual(await diff.getByRole('columnheader').allTextContents(), ['Line', 'Change']);
  const showContext = diff.getByRole('button', { name: 'Show 11 unchanged lines', exact: true });
  const hideContext = diff.getByRole('button', { name: 'Hide 11 unchanged lines', exact: true });
  const showPrefix = diff.getByRole('button', { name: 'Show 5 unchanged lines', exact: true });
  const hidePrefix = diff.getByRole('button', { name: 'Hide 5 unchanged lines', exact: true });
  await showContext.waitFor();
  assert.equal(await showContext.getAttribute('aria-expanded'), 'false');
  assert.equal(await tools.getByRole('button', { name: /^(Expand|Collapse) All$/ }).count(), 0);
  assert.equal(await diff.getByText('context 6', { exact: true }).count(), 0);
  await diff.getByText('context 3', { exact: true }).waitFor();
  await diff.getByText('context 15', { exact: true }).waitFor();
  await showContext.press('Enter');
  assert.equal(await hideContext.getAttribute('aria-expanded'), 'true');
  await showPrefix.waitFor();
  await showPrefix.click();
  await hidePrefix.waitFor();
  const diffRows = diff.locator('tbody tr:not(:has(td[colspan]))');
  assert.deepEqual(await diffRows.evaluateAll((rows) =>
    rows.map((row) => Array.from(row.children, (cell) => (cell.querySelector('code') ?? cell).textContent?.trim()))), [
    ...Array.from({ length: 8 }, (_, index) => [String(index + 1), `prefix ${index + 1}`]),
    ['9−', 'old'], ['9+', 'new'], ['10', 'shared'],
    ['11−', 'old tail'], ['11+', 'new tail'],
    ...Array.from({ length: 16 }, (_, index) => [String(index + 12), `context ${index + 1}`]),
    ['28', 'keep'], ['29−', 'remove final'],
  ]);
  const navigation = tools.getByRole('group', { name: 'Change navigation' });
  const previousChange = navigation.getByRole('button', { name: 'Previous change' });
  const nextChange = navigation.getByRole('button', { name: 'Next change' });
  await navigation.getByText('3 changes', { exact: true }).waitFor();
  assert.equal(await previousChange.isDisabled(), true);
  await nextChange.press('Enter');
  await navigation.getByText('Change 1 of 3', { exact: true }).waitFor();
  assert.equal(await diff.locator('[data-current-change]').count(), 2);
  await nextChange.press('Enter');
  await navigation.getByText('Change 2 of 3', { exact: true }).waitFor();
  await nextChange.press('Enter');
  await navigation.getByText('Change 3 of 3', { exact: true }).waitFor();
  assert.equal(await nextChange.isDisabled(), true);
  assert.ok(await diff.evaluate((element) => element.scrollTop > 0));
  await tools.getByRole('button', { name: `${samplePath}:10`, exact: true }).press('Enter');
  await pane.getByText('Line 10', { exact: true }).waitFor();
  assert.equal(await preview.locator('mark').textContent(), 'shared');
  await diff.getByRole('button', { name: /^Open added line 11:/ }).click();
  await pane.getByText('Line 11', { exact: true }).waitFor();
  assert.equal(await preview.locator('mark').textContent(), 'new tail');
  await diff.getByRole('button', { name: /^Open line 28 for removed line 29:/ }).press('Enter');
  await pane.getByText('Line 28', { exact: true }).waitFor();
  assert.equal(await preview.locator('mark').textContent(), 'keep');
  const view = tools.getByRole('radiogroup', { name: 'Diff view', exact: true });
  const unified = view.getByRole('radio', { name: 'Unified', exact: true });
  const split = view.getByRole('radio', { name: 'Split', exact: true });
  assert.equal(await unified.getAttribute('aria-checked'), 'true');
  await unified.press('ArrowRight');
  assert.equal(await split.getAttribute('aria-checked'), 'true');
  assert.deepEqual(await diff.getByRole('columnheader').allTextContents(), ['Old', 'Before', 'New', 'After']);
  assert.equal(await hideContext.getAttribute('aria-expanded'), 'true');
  assert.equal(await hidePrefix.getAttribute('aria-expanded'), 'true');
  assert.deepEqual(await diffRows.evaluateAll((rows) =>
    rows.map((row) => Array.from(row.children, (cell) => (cell.querySelector('code') ?? cell).textContent?.trim()))), [
    ...Array.from({ length: 8 }, (_, index) => [String(index + 1), `prefix ${index + 1}`, String(index + 1), `prefix ${index + 1}`]),
    ['9−', 'old', '9+', 'new'], ['10', 'shared', '10', 'shared'],
    ['11−', 'old tail', '11+', 'new tail'],
    ...Array.from({ length: 16 }, (_, index) => [String(index + 12), `context ${index + 1}`, String(index + 12), `context ${index + 1}`]),
    ['28', 'keep', '28', 'keep'], ['29−', 'remove final', '', ''],
  ]);
  assert.equal(await navigation.getByRole('status').textContent(), 'Change 3 of 3');
  assert.ok(await diff.evaluate((element) => element.scrollTop > 0));
  assert.match(await diff.locator('[data-current-change]').textContent() ?? '', /remove final/);
  await previousChange.click();
  await navigation.getByText('Change 2 of 3', { exact: true }).waitFor();
  assert.match(await diff.locator('[data-current-change]').textContent() ?? '', /old tail.*new tail/);
  await hideContext.press('Space');
  await showContext.waitFor();
  await hidePrefix.waitFor();
  await hidePrefix.press('Enter');
  await showPrefix.waitFor();
  assert.equal(await diff.getByText('context 6', { exact: true }).count(), 0);
  assert.equal(await navigation.getByRole('status').textContent(), 'Change 2 of 3');
  await diff.getByRole('button', { name: /^Open added line 9:/ }).click();
  await pane.getByText('Line 9', { exact: true }).waitFor();
  assert.equal(await preview.locator('mark').textContent(), 'new');
  await diff.getByRole('button', { name: /^Open line 28 for removed line 29:/ }).press('Enter');
  await pane.getByText('Line 28', { exact: true }).waitFor();
  assert.equal(await preview.locator('mark').textContent(), 'keep');
  await unified.click();
  assert.deepEqual(await diff.getByRole('columnheader').allTextContents(), ['Line', 'Change']);
  await showContext.waitFor();
  await showPrefix.waitFor();
  await showPrefix.press('Enter');
  await split.click();
  assert.equal(await page.evaluate(() => JSON.parse(localStorage.getItem('yokai:layout') ?? '{}').state?.diffView), 'split');
  await edit.press('Enter');
  await diff.waitFor({ state: 'hidden' });
  const secondEdit = tools.getByRole('button', { name: /^Edit sample again\b.*Completed$/ });
  await secondEdit.press('Enter');
  await showPrefix.waitFor();
  await showContext.waitFor();
  assert.equal(await split.getAttribute('aria-checked'), 'true');
  await unified.click();
  await secondEdit.press('Enter');
  await diff.waitFor({ state: 'hidden' });
  await edit.press('Enter');
  await hidePrefix.waitFor();
  await showContext.waitFor();
  assert.equal(await unified.getAttribute('aria-checked'), 'true');
  await tree.getByRole('treeitem', { name: 'notes', exact: true }).press('ArrowRight');
  await tree.getByRole('treeitem', { name: 'manual.txt', exact: true }).press('Enter');
  await preview.getByText('Opened from the workspace tree', { exact: true }).waitFor();
  assert.equal(await tree.getByRole('treeitem', { name: 'manual.txt', exact: true }).getAttribute('aria-selected'), 'true');
  await command.press('Enter');
  assert.equal(await tools.getByLabel('Command', { exact: true }).textContent(), '$ echo Check complete');
  assert.equal((await tools.getByLabel('Command output', { exact: true }).textContent())?.trim(), 'Check complete');
  assert.equal(await tools.getByRole('region', { name: 'Shell details' }).getByText('Success').count(), 0);
  // A call that simply worked shows no status; screen readers still hear it in the row's name.
  assert.equal(await command.locator('.ui-status').count(), 0);
  const copyOutput = tools.getByRole('button', { name: 'Copy command output' });
  assert.equal((await copyOutput.textContent())?.trim(), '');
  await copyOutput.click();
  await tools.getByRole('status').filter({ hasText: 'Copied' }).waitFor({ state: 'attached' });
  assert.equal((await application.evaluate(({ clipboard }) => clipboard.readText())).trim(), 'Check complete');
  await message.fill('stop');
  await send.click();
  await log.getByText('Grok turn 2.', { exact: true }).waitFor();
  await page.getByRole('button', { name: 'Stop response' }).click();
  await log.getByText('Response stopped.', { exact: true }).waitFor();
  await message.fill('model');
  await send.click();
  await log.getByText(/Grok turn 3. Model: catalog-only/).waitFor();
  await page.getByText('Response complete.', { exact: true }).waitFor();
  await diff.getByRole('button', { name: /^Open line 28 for removed line 29:/ }).press('Enter');
  await navigation.getByText('Change 3 of 3', { exact: true }).waitFor();
  await pane.getByText('Line 28', { exact: true }).waitFor();
  const scrollTop = await diff.evaluate((element) => {
    element.scrollTop = 34;
    return element.scrollTop;
  });
  assert.equal(scrollTop, 34);
  const readPosition = (target: typeof page) => target.evaluate(async (path) => {
    const snapshot = await (window as unknown as { yokai: DesktopApi }).yokai.agentSnapshot(undefined);
    if (!snapshot.ok) return undefined;
    return snapshot.value.sessions.flatMap((session) => session.turns).flatMap((turn) => turn.toolCalls ?? [])
      .find((call) => call.title === 'Edit sample')?.diffs?.find((diff) => diff.path === path)?.position;
  }, samplePath);
  let position = await readPosition(page);
  for (let attempt = 0; attempt < 50 && position?.unified?.top !== scrollTop; attempt++) {
    await delay(20);
    position = await readPosition(page);
  }
  assert.equal(position?.change, 2);
  assert.equal(position?.unified?.top, scrollTop);
  const restored = await relaunch();
  const persistedPosition = await readPosition(restored);
  assert.equal(persistedPosition?.unified?.top, scrollTop, JSON.stringify(persistedPosition));
  await restored.getByRole('navigation', { name: 'Standalone threads' }).getByRole('link', { name: 'approve', exact: true }).click();
  const restoredLog = restored.getByRole('log', { name: 'Agent conversation' });
  const savedTools = restoredLog.getByRole('region', { name: 'Tool calls' });
  const savedDiff = savedTools.getByLabel(`Changes to ${samplePath}`, { exact: true });
  await savedDiff.getByRole('button', { name: 'Hide 5 unchanged lines', exact: true }).waitFor();
  assert.equal(await restoredLog.locator('[data-turn-summary]').getAttribute('aria-expanded'), 'true');
  assert.equal(await savedTools.getByRole('button', { name: /^Edit sample\b(?! again).*Completed$/ }).getAttribute('aria-expanded'), 'true');
  assert.equal(await savedTools.getByRole('button', { name: /^Edit sample again\b.*Completed$/ }).getAttribute('aria-expanded'), 'false');
  await savedDiff.getByRole('button', { name: 'Show 11 unchanged lines', exact: true }).waitFor();
  await savedTools.getByRole('group', { name: 'Change navigation' }).getByText('Change 3 of 3', { exact: true }).waitFor();
  assert.equal(await savedDiff.evaluate((element) => element.scrollTop), scrollTop);
  await savedDiff.getByRole('button', { name: /^Open added line 11:/ }).click();
  const savedPreview = restored.getByRole('region', { name: 'Files', exact: true });
  await savedPreview.getByText('Line 11', { exact: true }).waitFor();
  assert.equal(await savedPreview.locator('mark').textContent(), 'new tail');
  // The chain is restored with its command output.
  const savedCommand = savedTools.getByRole('button', { name: /^Run check.*echo Check complete/ });
  await savedCommand.press('Enter');
  await restoredLog.getByLabel('Command output').filter({ hasText: 'Check complete' }).first().waitFor();
});

test('an idle thread switches agents and keeps its workspace, transcript, and turn ownership', { timeout: 45_000 }, async (context) => {
  const { application, page, workspace } = await launchWorkbench(context, true, true);
  await application.evaluate(({ dialog }, folder) => {
    let attempts = 0;
    dialog.showOpenDialog = async () => {
      if (attempts++ !== 0) throw new Error('Expected the confirmed standalone workspace to be reused');
      return { canceled: false, filePaths: [folder] };
    };
  }, workspace);
  const button = (name: string) => page.getByRole('button', { name, exact: true });
  const log = page.getByRole('log', { name: 'Agent conversation' });
  const composer = page.getByRole('textbox', { name: 'Message' });
  async function choose(agent: string, model: string) {
    await button('Model').click();
    await page.getByRole('tab', { name: agent, exact: true }).click();
    await page.getByRole('option', { name: model, exact: true }).click();
    await button('Model').getByText(model, { exact: true }).waitFor();
  }
  async function send(prompt: string) {
    await composer.fill(prompt);
    await button('Send message').click();
  }

  await button('New thread').click();
  await choose('Mock', 'Mock agent');
  await send('Keep this reply');
  await log.getByText(/Prompt: Keep this reply/).waitFor();
  await page.getByText('Response complete.', { exact: true }).waitFor();
  const threadUrl = page.url();

  await composer.fill('workspace');
  await button('Model').click();
  await page.getByRole('tab', { name: 'Codex', exact: true }).click();
  await page.getByText('Switching agent starts a fresh session.', { exact: true }).waitFor();
  await page.getByRole('option', { name: 'Fast', exact: true }).click();
  await chooseEffort(page.getByRole('slider', { name: 'Effort', exact: true }), 'Medium');
  await button('Use model').and(page.locator(':enabled')).press('Enter');
  await page.getByText(/Codex will answer the next message in a fresh agent session/).waitFor();
  assert.equal(await composer.innerText(), 'workspace');
  await button('Send message').click();
  await log.getByText(/Codex turn 1\. Workspace: workspace\. Model: fast\. Effort: medium/).waitFor();
  await page.getByText('Response complete.', { exact: true }).waitFor();
  await send('approve');
  await button('Allow once').waitFor();
  assert.equal(await button('Model').isDisabled(), true);
  await button('Deny').click();
  await log.getByText(/Permission outcome: deny/).waitFor();
  await page.getByText('Response complete.', { exact: true }).waitFor();

  await choose('Grok Build', 'Standard');
  await send('workspace');
  await log.getByText(/Grok turn 1\. Workspace: workspace/).waitFor();
  await page.getByText('Response complete.', { exact: true }).waitFor();

  assert.equal(await log.getByRole('group', { name: 'Codex', exact: true }).getByText('Fast', { exact: true }).count(), 1, 'named only where the agent or model changes');
  await log.getByRole('group', { name: 'Mock', exact: true }).getByText(/Prompt: Keep this reply/).waitFor();
  assert.equal(page.url(), threadUrl);
  assert.equal(await page.getByRole('heading', { name: 'Keep this reply', exact: true }).count(), 1);
  assert.equal(await log.getByRole('article').count(), 4);
});

test('Home scopes threads to a whole project and supports the unified model picker', { timeout: 40_000 }, async (context) => {
  const { application, page, workspace } = await launchWorkbench(context, false, true);
  const userData = await application.evaluate(({ app }) => app.getPath('userData'));
  assert.equal(await realpath(userData), path.dirname(workspace));
  const notes = path.join(userData, 'notes');
  const scratch = path.join(userData, 'scratch');
  await Promise.all([mkdir(notes), mkdir(scratch)]);
  await application.evaluate(({ dialog }, folders) => {
    let picks = 0;
    dialog.showOpenDialog = async (_owner, options?: Electron.OpenDialogOptions) => {
      if (options?.buttonLabel !== 'Add folders' || !options.properties?.includes('multiSelections')) {
        throw new Error('Expected the multi-folder picker; Codex should use all project folders.');
      }
      picks++;
      return { canceled: false, filePaths: picks === 1 ? folders.slice(0, 2) : [folders[0]!, folders[2]!] };
    };
  }, [workspace, notes, scratch]);
  const button = (name: string) => page.getByRole('button', { name, exact: true });
  const heading = (name: string) => page.getByRole('heading', { name, exact: true, level: 1 });
  const projectName = 'Research workspace';
  const project = page.getByRole('group', { name: projectName, exact: true });
  const projectToggle = project.getByRole('button', { name: projectName, exact: true });
  const details = page.getByRole('region', { name: `${projectName} details`, exact: true });
  const projectLink = details.getByRole('link', { name: `Open ${projectName} overview`, exact: true });
  async function openProjectOverview() {
    await projectToggle.hover();
    await projectLink.click();
    await details.waitFor({ state: 'hidden' });
  }
  const addProject = button('Add project');
  assert.equal(await addProject.evaluate((element) => getComputedStyle(element).opacity), '1');
  const newThread = button('New thread');
  await newThread.focus();
  await page.keyboard.press('Tab');
  const search = button('Search');
  assert.equal(await search.evaluate((element) => element === document.activeElement), true);
  // Extensions, Tools and the list's options come between Search and the new project button.
  await addProject.focus();
  await page.keyboard.press('Enter');
  const modal = page.getByRole('dialog', { name: 'New project' });
  const name = modal.getByRole('textbox', { name: 'Project name' });
  const create = modal.getByRole('button', { name: 'Create project' });
  await modal.waitFor();
  await name.and(page.locator(':focus')).waitFor();
  await modal.getByRole('status').getByText('0 of 16 selected').waitFor();
  assert.equal(await create.isEnabled(), false);
  await name.fill('Cancelled project');
  await modal.getByRole('button', { name: 'Cancel' }).click();
  await modal.waitFor({ state: 'hidden' });
  await button('Add project').click();
  await modal.waitFor();
  assert.equal(await name.inputValue(), '');
  await name.fill(projectName);
  assert.equal(await create.isEnabled(), false);
  const folders = modal.getByRole('list', { name: 'Selected source folders' });
  const addFolders = modal.getByRole('button', { name: 'Add folders' });
  await addFolders.click();
  await folders.getByText('notes', { exact: true }).waitFor();
  await folders.getByRole('listitem').filter({ hasText: 'Working directory' }).getByText('workspace', { exact: true }).waitFor();
  await modal.getByRole('status').getByText('2 of 16 selected').waitFor();
  await addFolders.click();
  await folders.getByRole('button', { name: /^Remove scratch · / }).click();
  await addFolders.and(page.locator(':focus')).waitFor();
  assert.equal(await folders.getByRole('listitem').count(), 2);
  assert.equal(await create.evaluate(async (element) => {
    await Promise.all(element.getAnimations().map((animation) => animation.finished));
    return getComputedStyle(element).backgroundColor;
  }), 'rgb(236, 236, 236)');
  await create.click();
  await modal.waitFor({ state: 'hidden' });
  await heading(projectName).waitFor();
  assert.equal(await projectToggle.locator('svg').count(), 1);
  assert.equal(await project.evaluate((element) => getComputedStyle(element.parentElement!).borderTopWidth), '0px');
  assert.equal(await project.evaluate((element) => getComputedStyle(element).borderBottomWidth), '0px');
  assert.equal(await projectLink.count(), 0);
  assert.equal(await projectToggle.getAttribute('aria-expanded'), 'true');
  await projectToggle.hover();
  await details.getByRole('heading', { name: projectName, exact: true }).waitFor();
  assert.equal(await details.evaluate((element) => getComputedStyle(element.parentElement!).padding), '0px');
  await details.getByText('0 threads', { exact: true }).waitFor();
  await details.getByRole('heading', { name: 'Source folders · 2', exact: true }).waitFor();
  assert.match(await details.getByRole('list').textContent() ?? '', /notes · /);
  await projectToggle.focus();
  await page.keyboard.press('Tab');
  assert.equal(await projectLink.evaluate((element) => element === document.activeElement), true);
  await page.keyboard.press('Escape');
  await details.waitFor({ state: 'hidden' });
  const standalone = page.getByRole('navigation', { name: 'Standalone threads' });
  assert.equal(await newThread.count(), 1);
  const idleBackground = await newThread.evaluate((element) => getComputedStyle(element).backgroundColor);
  assert.equal(idleBackground, 'rgba(0, 0, 0, 0)');
  async function hoverBackground(row: typeof newThread) {
    await row.hover();
    return row.evaluate(async (element) => {
      // A transition replaced by another is rejected rather than finished.
      await Promise.allSettled(element.getAnimations().map((animation) => animation.finished));
      return getComputedStyle(element).backgroundColor;
    });
  }
  assert.equal(await standalone.getByRole('link').count(), 0);
  await projectToggle.evaluate((element) => element.blur());
  const hoveredBackground = await hoverBackground(projectToggle);
  assert.equal(hoveredBackground, 'rgb(37, 37, 37)');
  assert.equal(await hoverBackground(newThread), hoveredBackground);
  const sidebarInk = await newThread.evaluate((element) => getComputedStyle(element).color);
  const fontSize = (row: typeof newThread) => row.evaluate((element) => parseFloat(getComputedStyle(element).fontSize));
  assert.ok(await fontSize(page.getByRole('heading', { name: 'Projects', exact: true })) < await fontSize(projectToggle));

  await newThread.click();
  const composer = page.getByRole('region', { name: 'Message composer' });
  // The visible box holds the message and Send; the chips sit under it inside the same region.
  const composerBox = composer.locator('form');
  const select = (label: string) => composer.getByRole(label === 'Model' ? 'button' : 'combobox', { name: label, exact: true });
  async function choose(label: string, value: string) {
    await select(label).click();
    if (label === 'Model') {
      const tab = value === 'Mock agent' ? 'Mock' : 'Codex';
      await page.getByRole('tab', { name: tab, exact: true }).click();
    }
    await page.getByRole('option', { name: value, exact: true }).click();
    if (label === 'Model' && value !== 'Mock agent') await button('Use model').and(page.locator(':enabled')).click();
  }
  const message = composer.getByRole('textbox', { name: 'Message' });
  await select('Project').getByText(projectName).waitFor();
  assert.equal(await message.evaluate((element) => element === document.activeElement), true);
  const focusedBackground = await composerBox.evaluate((element) => {
    const { backgroundColor, backgroundImage } = getComputedStyle(element);
    return { backgroundColor, backgroundImage };
  });
  await select('Project').focus();
  assert.deepEqual(await composerBox.evaluate((element) => {
    const { backgroundColor, backgroundImage } = getComputedStyle(element);
    return { backgroundColor, backgroundImage };
  }), focusedBackground);
  await select('Project').press('Shift+Tab');
  await message.and(page.locator(':focus')).waitFor();
  assert.equal(await composerBox.evaluate((element) => getComputedStyle(element).outlineStyle), 'solid');
  await message.press('x');
  assert.equal(await message.innerText(), 'x');
  await message.and(page.locator(':focus')).waitFor();
  await composerBox.evaluate(async (element) => {
    const fades = element.getAnimations().filter((animation) =>
      animation instanceof CSSAnimation && animation.animationName === 'ui-input-focus-fade');
    await Promise.all(fades.map((fade) => fade.finished));
  });
  assert.equal(await composerBox.evaluate((element) => getComputedStyle(element).outlineStyle), 'none');
  await message.press('Backspace');
  const emptyHeight = await composerBox.evaluate((element) => element.getBoundingClientRect().height);
  assert.ok(emptyHeight < 90);
  const send = button('Send message');
  assert.equal(await send.evaluate((element) => {
    const { width, height } = element.getBoundingClientRect();
    return width === 32 && height === 32 && parseFloat(getComputedStyle(element).borderTopLeftRadius) === 10;
  }), true);
  const background = (control: typeof send) => control.evaluate(async (element) => {
    await Promise.all(element.getAnimations().map((animation) => animation.finished));
    return getComputedStyle(element).backgroundColor;
  });
  // The composer box uses the sidebar fill, a step above the canvas.
  assert.equal(await background(composerBox), 'rgb(22, 22, 22)');
  assert.equal(await send.isDisabled(), true);
  assert.equal(await send.evaluate((element) => getComputedStyle(element).color), 'rgb(148, 148, 148)');
  const idleIcon = await send.locator('svg').innerHTML();
  await message.fill('One line\nTwo lines\nThree lines');
  // The box grows on the next frames, so wait for them.
  assert.ok(await composerBox.evaluate(async (element, before) => {
    for (let frame = 0; frame < 3; frame++) await new Promise(requestAnimationFrame);
    return element.getBoundingClientRect().height > before;
  }, emptyHeight));
  await send.and(page.locator(':enabled')).waitFor();
  assert.equal(await background(send), 'rgb(255, 255, 255)');
  assert.equal(await send.getAttribute('aria-keyshortcuts'), 'Enter');
  assert.equal(await send.locator('svg').innerHTML(), idleIcon);
  await message.clear();
  const projectSelect = select('Project');
  assert.equal(await projectSelect.evaluate((element) => getComputedStyle(element, '::after').content), 'none');
  await projectSelect.press('Enter');
  const projectChoices = page.getByRole('listbox');
  await projectChoices.waitFor();
  assert.equal(await projectChoices.getAttribute('data-side'), 'top');
  assert.ok((await projectChoices.getByRole('option', { name: projectName }).boundingBox())!.height <= 30);
  assert.equal(await projectChoices.getByRole('option', { name: projectName }).getAttribute('aria-selected'), 'true');
  await page.keyboard.press('Escape');
  await projectChoices.waitFor({ state: 'hidden' });
  assert.equal(await projectSelect.evaluate((element) => element === document.activeElement), true);
  await choose('Project', 'No project');
  await choose('Model', 'Mock agent');
  await select('Model').getByText('Mock agent').waitFor();
  await select('Model').locator('img').waitFor({ state: 'detached' });
  await select('Project').getByText('No project').waitFor();
  const standaloneTitle = 'Walk through wide screens and window sizing';
  await message.fill(standaloneTitle);
  await button('Send message').click();
  const standaloneThread = standalone.getByRole('link', { name: standaloneTitle, exact: true });
  // The first span holds the status mark; the title follows it.
  const standaloneLabel = standaloneThread.locator('span').nth(1);
  assert.deepEqual(await standaloneLabel.evaluate((element) => {
    const { textAlign, whiteSpace, textOverflow } = getComputedStyle(element);
    return { textAlign, whiteSpace, textOverflow, clipped: element.scrollWidth > element.clientWidth };
  }), { textAlign: 'left', whiteSpace: 'nowrap', textOverflow: 'ellipsis', clipped: true });
  // The whole title is in the preview that hovering opens.
  // A preview opens for a pointer that moves over the row.
  const rowBox = (await standaloneThread.boundingBox())!;
  await page.mouse.move(rowBox.x + 400, rowBox.y);
  await page.mouse.move(rowBox.x + 60, rowBox.y + rowBox.height / 2, { steps: 8 });
  const preview = page.getByRole('button', { name: 'Follow up' });
  await preview.waitFor();
  await page.getByText(standaloneTitle, { exact: true }).last().waitFor();
  await page.keyboard.press('Escape');
  await preview.waitFor({ state: 'hidden' });
  assert.equal(await projectToggle.getAttribute('data-active-project'), 'false');
  assert.equal(await projectToggle.locator('span').evaluate((element) => getComputedStyle(element).color), sidebarInk);

  await button('New thread').click();
  await choose('Project', projectName);
  await choose('Model', 'Standard');
  await select('Model').getByText('Standard', { exact: true }).waitFor();
  const projectControl = await select('Project').boundingBox();
  const modelControl = await select('Model').boundingBox();
  const sendControl = await button('Send message').boundingBox();
  assert.ok(projectControl && modelControl && sendControl);
  // Project and model sit as chips under the box: project at the start, model at the end under Send.
  assert.ok(projectControl.x < modelControl.x);
  assert.ok(projectControl.y >= sendControl.y + sendControl.height && modelControl.y >= sendControl.y + sendControl.height);
  assert.ok(Math.abs(modelControl.x + modelControl.width - (sendControl.x + sendControl.width)) <= 12);
  await message.fill('workspace');
  await button('Send message').click();
  await heading('workspace').waitFor();
  const sidebarThread = project.getByRole('link', { name: 'workspace', exact: true });
  await sidebarThread.waitFor();
  assert.equal(await sidebarThread.getAttribute('aria-current'), 'page');
  assert.equal(await hoverBackground(sidebarThread), 'rgb(46, 46, 46)');
  assert.equal(await standaloneThread.evaluate((element) => getComputedStyle(element).backgroundColor), idleBackground);
  await projectToggle.press('Enter');
  assert.equal(await projectToggle.getAttribute('aria-expanded'), 'false');
  await sidebarThread.waitFor({ state: 'hidden' });
  await heading('workspace').waitFor();
  await projectToggle.click();
  assert.equal(await projectToggle.getAttribute('aria-expanded'), 'true');
  await sidebarThread.waitFor();
  const log = page.getByRole('log', { name: 'Agent conversation' });
  await log.getByText(/Workspace: workspace, notes/).waitFor();
  await choose('Model', 'Fast');
  await select('Model').getByText('Fast').waitFor();
  await message.fill('model');
  await button('Send message').click();
  await log.getByText(/Model: fast/).waitFor();

  await button('New thread').click();
  await choose('Model', 'Fast');
  await select('Model').getByText('Fast', { exact: true }).waitFor();
  await message.fill('model');
  await button('Send message').click();
  await heading('model').waitFor();
  await log.getByText(/Model: fast/).waitFor();
  await button('New thread').click();
  await choose('Model', 'Mock agent');
  await select('Project').getByText(projectName).waitFor();
  await select('Model').getByText('Mock agent').waitFor();

  await page.reload();
  await project.getByRole('link', { name: 'workspace' }).waitFor();
  await openProjectOverview();
  await page.getByRole('main').getByText(/^notes · /).waitFor();
  const projectThreads = page.getByRole('region', { name: 'Project threads' });
  await projectThreads.getByRole('link', { name: 'workspace', exact: true }).click();
  await heading('workspace').waitFor();
  await openProjectOverview();
  await button('Remove project').click();
  await heading('New thread').waitFor();
  assert.equal(await project.isVisible(), false);
  await standalone.getByRole('link', { name: 'workspace' }).waitFor();

  const leftDivider = page.getByRole('separator', { name: 'Resize left sidebar' });
  await leftDivider.press('End');
  const mountedTitleTooltip = page.getByRole('tooltip', { includeHidden: true }).filter({ hasText: standaloneTitle });
  await mountedTitleTooltip.waitFor({ state: 'detached' });
  assert.equal(await standaloneLabel.evaluate((element) => element.scrollWidth > element.clientWidth), false);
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
  await page.getByRole('heading', { name: 'Start a conversation' }).waitFor();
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
  await main.getByRole('heading', { name: 'Installed extensions' }).waitFor();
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
  await answer('Trust for this session');
  await page.getByRole('navigation', { name: 'Extension pages' }).getByRole('link', { name: 'Hello Yokai' }).click();
  await button('Disable').waitFor();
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
  await page.waitForURL(url => url.hash.includes('/tools/example.hello.echo'));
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
  await button('Disable').click();
  await button('Enable').waitFor();
  assert.equal(await button('Search').count(), 1);
  await page.keyboard.press(process.platform === 'darwin' ? 'Meta+k' : 'Control+k');
  await searchDialog.getByText('Quick actions').waitFor();
  await searchDialog.getByRole('button', { name: 'Extensions', exact: true }).click();
  await searchInput.fill('example.hello.greet');
  await searchDialog.getByText('No matches in extensions.').waitFor();
  assert.equal(await searchDialog.getByRole('option', { name: 'Say hello' }).count(), 0);
  await page.keyboard.press('Escape');
  await nav.getByRole('link', { name: 'Tools' }).click();
  await page.getByText('No tools available').waitFor();

  await main.getByRole('link', { name: 'Manage extensions' }).click();
  await page.getByRole('navigation', { name: 'Extension pages' }).getByRole('link', { name: 'Hello Yokai' }).click();
  await button('Enable').click();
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

  await firstThread.click();
  assert.equal(await message.innerText(), 'Draft kept when switching');
  await log.getByText(/Prompt: First prompt/).waitFor();
  await button('Search').click();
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
  await page.reload();
  await heading('Second thread').waitFor();
  await log.getByText(/Prompt: Try again/).waitFor();
  assert.deepEqual(errors, []);
});

test('Yokai mark and Outfit wordmark sit in the sidebar footer', { timeout: 30_000 }, async (context) => {
  const { page } = await launchWorkbench(context);
  const toolbar = page.locator('.sidebar-toolbar');
  const brand = page.locator('#workbench-sidebar footer').getByRole('img', { name: 'Yokai' });
  await brand.waitFor();
  assert.equal((await brand.textContent())?.trim(), 'yokai');
  // The mark is drawn in the text color, so it needs no second asset for another theme.
  assert.deepEqual(await brand.locator('svg').evaluate((mark) => {
    const { width, height } = mark.getBoundingClientRect();
    return { width, height, fill: getComputedStyle(mark).fill === getComputedStyle(mark.parentElement!).color };
  }), { width: 20, height: 20, fill: true });
  assert.equal(await brand.evaluate(async (wordmark) => {
    const { fontFamily, fontWeight, fontSize } = getComputedStyle(wordmark);
    const faces = await document.fonts.load(`${fontWeight} ${fontSize} ${fontFamily}`, 'yokai');
    return faces.some((face) => face.family === 'Outfit' && face.weight === '700' && face.status === 'loaded');
  }), true);
  assert.equal(await toolbar.getByRole('img', { name: 'Yokai' }).count(), 0);

  // Hiding the sidebar takes the footer with it, and leaves a way back and a new thread.
  await toolbar.getByRole('button', { name: 'Collapse left sidebar' }).press('Space');
  await brand.waitFor({ state: 'hidden' });
  await toolbar.getByRole('button', { name: 'New thread' }).waitFor();
  await toolbar.getByRole('button', { name: 'Expand left sidebar' }).press('Space');
  await brand.waitFor();
});

test('sidebar footer and history controls remain usable when collapsed', { timeout: 30_000 }, async (context) => {
  const { application, page } = await launchWorkbench(context);
  const button = (name: string) => page.getByRole('button', { name, exact: true });
  const heading = (name: string) => page.getByRole('heading', { name, exact: true });
  const sidebar = page.getByRole('complementary', { name: 'Workbench sidebar' });
  const footer = sidebar.locator('footer');
  const settings = footer.getByRole('link', { name: 'Settings' });

  await heading('New thread').waitFor();
  if (process.platform === 'darwin') {
    const chrome = await application.evaluate(({ BrowserWindow }) => {
      const owner = BrowserWindow.getAllWindows()[0];
      if (!owner) throw new Error('Workbench window unavailable');
      return { lights: owner.getWindowButtonPosition(), offset: owner.getContentBounds().y - owner.getBounds().y };
    });
    assert.deepEqual(chrome.lights, macWindowChrome.trafficLightPosition);
    assert.equal(chrome.offset, 0);
    assert.equal(await page.locator('.workspace-header').evaluate((header) => header.getBoundingClientRect().top), 0);
  }
  assert.equal(await button('Back').isDisabled(), true);
  assert.equal(await button('Forward').isDisabled(), true);
  assert.equal(await footer.evaluate((element) =>
    element.getBoundingClientRect().bottom === element.parentElement?.getBoundingClientRect().bottom), true);

  const separator = page.getByRole('separator', { name: 'Resize left sidebar' });
  const appSections = sidebar.getByRole('navigation', { name: 'App sections' });
  const home = footer.getByRole('link', { name: 'Home', exact: true });
  assert.equal(await page.locator('.workspace-shell [title]').count(), 0);
  await home.hover();
  await page.getByRole('tooltip').filter({ hasText: 'Home' }).waitFor();
  await separator.press('ArrowRight');
  await appSections.getByRole('link', { name: 'Extensions', exact: true }).click();
  await heading('Installed extensions').waitFor();
  await settings.click();
  await heading('General').waitFor();
  await page.getByRole('navigation', { name: 'Settings pages' }).getByRole('link', { name: 'Appearance' }).click();
  await heading('Appearance').waitFor();
  await button('Reset sidebar widths').click();
  assert.equal(await button('Reset sidebar widths').isDisabled(), true);
  const utilityToggle = page.getByRole('switch', { name: 'Show Files on Home' });
  const sidebarToggle = page.getByRole('switch', { name: 'Show left sidebar' });
  await utilityToggle.press('Space');
  await sidebarToggle.press('Space');
  assert.equal(await utilityToggle.getAttribute('aria-checked'), 'false');
  assert.equal(await settings.isVisible(), false);
  assert.equal(await button('Expand left sidebar').isVisible(), true);
  assert.equal(await button('Back').count(), 0);
  const toggle = await button('Expand left sidebar').boundingBox();
  const title = await page.locator('.workspace-header').getByText('Settings', { exact: true }).boundingBox();
  const toolbar = await sidebar.locator('.sidebar-toolbar').boundingBox();
  const header = await page.locator('.workspace-header').boundingBox();
  assert.ok(toggle && title && toolbar && header);
  assert.ok(title.x >= toggle.x + toggle.width);
  assert.ok(header.x >= toolbar.x + toolbar.width, 'Workspace drag area must not overlap sidebar controls');

  await button('Expand left sidebar').click();
  await separator.waitFor();
  assert.equal(await sidebarToggle.getAttribute('aria-checked'), 'true');
  await button('Collapse left sidebar').click();
  assert.equal(await sidebarToggle.getAttribute('aria-checked'), 'false');
  await button('Expand left sidebar').click();

  await button('Back').click();
  await heading('General').waitFor();
  await button('Back').click();
  await heading('Installed extensions').waitFor();
  await button('Back').click();
  await heading('New thread').waitFor();
  assert.equal(await page.getByRole('complementary', { name: 'Additional windows' }).isVisible(), false);
  assert.equal(await button('Back').isDisabled(), true);
  await button('Forward').click();
  await heading('Installed extensions').waitFor();
  await button('Forward').click();
  await heading('General').waitFor();
  await button('Forward').click();
  await heading('Appearance').waitFor();
  assert.equal(await button('Forward').isDisabled(), true);

  // A hidden sidebar is peeked at with the keyboard and leaves the workspace where it was.
  await button('Collapse left sidebar').click();
  await page.keyboard.press(process.platform === 'darwin' ? 'Meta+Shift+B' : 'Control+Shift+B');
  await page.getByRole('region', { name: 'Settings sidebar' }).waitFor();
  assert.equal(await page.locator('.workspace-header').evaluate((element) => element.getBoundingClientRect().x), header.x);
  await page.keyboard.press('Escape');
  await page.getByRole('region', { name: 'Settings sidebar' }).waitFor({ state: 'hidden' });
});

test('macOS fullscreen reclaims the traffic-light inset in both sidebar layouts',
  { skip: process.platform !== 'darwin', timeout: 30_000 }, async (context) => {
    const { application, page } = await launchWorkbench(context);
    const toolbar = page.locator('.sidebar-toolbar');
    const title = page.getByRole('heading', { name: 'New thread', exact: true });
    const button = (name: string) => toolbar.getByRole('button', { name, exact: true });
    const left = async (name: string) => {
      const box = await button(name).boundingBox();
      assert.ok(box);
      return box.x;
    };
    const fullscreen = async (enabled: boolean) => {
      // Trigger Electron's window events without depending on a macOS Spaces animation in CI.
      await application.evaluate(({ BrowserWindow }, value) => {
        const owner = BrowserWindow.getAllWindows()[0];
        if (!owner) throw new Error('Workbench window unavailable');
        owner.emit(value ? 'enter-full-screen' : 'leave-full-screen');
      }, enabled);
      await page.locator(`.workspace-shell[data-fullscreen="${enabled}"]`).waitFor();
    };

    await title.waitFor();
    const windowedToggle = await left('Collapse left sidebar');
    const windowedBack = await left('Back');
    const windowedForward = await left('Forward');
    await fullscreen(true);
    assert.ok(await left('Collapse left sidebar') < windowedToggle);
    assert.equal(await left('Forward'), windowedForward);
    assert.equal(await left('Back'), windowedBack);

    await button('Collapse left sidebar').click();
    const fullscreenTitle = await title.boundingBox();
    assert.ok(fullscreenTitle);
    assert.ok(await left('Expand left sidebar') < windowedToggle);
    assert.equal(await button('Back').count(), 0);
    await fullscreen(false);
    const windowedTitle = await title.boundingBox();
    assert.ok(windowedTitle && windowedTitle.x > fullscreenTitle.x);
    assert.equal(await left('Expand left sidebar'), windowedToggle);
    await button('Expand left sidebar').click();
    assert.equal(await left('Back'), windowedBack);
  });

test('a thread is deleted only after confirmation and stays deleted after restart', { timeout: 40_000 }, async (context) => {
  const { page, relaunch } = await launchWorkbench(context);
  const button = (name: string) => page.getByRole('button', { name, exact: true });
  const dialog = page.getByRole('dialog', { name: 'Delete thread?' });
  const thread = page.getByRole('link', { name: 'Disposable prompt' });
  await button('New thread').click();
  await page.getByRole('textbox', { name: 'Message' }).fill('Disposable prompt');
  await button('Send message').click();
  await page.getByRole('status').filter({ hasText: 'Response complete.' }).waitFor();

  const deleteItem = page.getByRole('menuitem', { name: 'Delete thread' });
  await button('Thread actions').click();
  await deleteItem.click();
  await dialog.getByRole('button', { name: 'Cancel', exact: true }).click();
  await dialog.waitFor({ state: 'hidden' });
  await button('Thread actions').and(page.locator(':focus')).waitFor();
  assert.equal(await thread.count(), 1);

  await button('Thread actions').press('Enter');
  await deleteItem.press('Enter');
  await dialog.getByRole('button', { name: 'Delete', exact: true }).click();
  await thread.waitFor({ state: 'detached' });
  await page.getByRole('heading', { name: 'Thread unavailable' }).waitFor({ state: 'hidden' });

  const restored = await relaunch();
  await restored.getByRole('navigation', { name: 'Standalone threads' }).waitFor();
  assert.equal(await restored.getByRole('link', { name: 'Disposable prompt' }).count(), 0);
});

test('the thread menu sits before the header panels and reaches the thread from one place', { timeout: 40_000 }, async (context) => {
  const { application, page } = await launchWorkbench(context);
  await application.evaluate(({ clipboard }) => {
    clipboard.writeText = async (value) => { Reflect.set(clipboard, 'testCopy', value); };
  });
  const copied = () => application.evaluate(({ clipboard }) => Reflect.get(clipboard, 'testCopy') as string);
  const button = (name: string) => page.getByRole('button', { name, exact: true });
  const choose = async (name: string) => {
    await button('Thread actions').click();
    await page.getByRole('menuitem', { name, exact: true }).click();
  };
  await button('New thread').click();
  await page.getByRole('textbox', { name: 'Message' }).fill('Menu prompt');
  await button('Send message').click();
  await page.getByRole('status').filter({ hasText: 'Response complete.' }).waitFor();

  // The right sidebar starts open; shut it so that its button joins the header.
  await button('Collapse right sidebar').click();
  const left = async (name: string) => (await button(name).boundingBox())!.x;
  assert.ok(await left('Thread actions') < await left('Summary'));
  assert.ok(await left('Summary') < await left('Expand right sidebar'));

  await button('Thread actions').click();
  assert.deepEqual((await page.getByRole('menuitem').allInnerTexts()).map((text) => text.split('\n')[0]),
    ['New thread', 'Send follow-up', 'Rename', 'Pin', 'Mark unread', 'Review changes', 'Browse files', 'Copy last reply', 'Copy title', 'Archive', 'Delete thread']);
  assert.equal(await page.getByRole('menu').getByRole('separator').count(), 3);
  await page.keyboard.press('Escape');

  // The header drags the window, and Playwright's clicks do not feel that: a menu drawn inside it has to
  // give its pixels back, or a real pointer moves the window instead of choosing anything.
  const dragging = (selector: string) => page.locator(selector).evaluateAll((nodes) =>
    nodes.filter((node) => getComputedStyle(node).getPropertyValue('-webkit-app-region') === 'drag').length);
  await button('Thread actions').click();
  await page.getByRole('menu').waitFor();
  assert.equal(await dragging('[role="menu"], [role="menuitem"]'), 0);
  await page.keyboard.press('Escape');
  await choose('Delete thread');
  await page.getByRole('dialog', { name: 'Delete thread?' }).waitFor();
  assert.equal(await dragging('[role="dialog"], [role="dialog"] *'), 0);
  await page.keyboard.press('Escape');

  await choose('Copy title');
  assert.equal(await copied(), 'Menu prompt');
  await choose('Copy last reply');
  assert.match(await copied(), /Mock response complete/);

  await choose('Review changes');
  await page.getByRole('tab', { name: 'Changes', selected: true }).waitFor();
  await choose('Browse files');
  await page.getByRole('tab', { name: 'Files', selected: true }).waitFor();

  // Renaming, pinning and archiving show in the sidebar, and archiving can be undone.
  const sidebar = page.getByRole('region', { name: 'Home sidebar' });
  await choose('Rename');
  const rename = page.getByRole('dialog', { name: 'Rename thread' });
  await rename.getByRole('textbox', { name: 'Title' }).fill('Renamed thread');
  await rename.getByRole('button', { name: 'Rename' }).click();
  await sidebar.getByRole('link', { name: 'Renamed thread', exact: true }).waitFor();
  await choose('Pin');
  await sidebar.getByRole('region', { name: 'Pinned' }).getByRole('link', { name: 'Renamed thread', exact: true }).waitFor();
  await choose('Archive');
  await sidebar.getByRole('region', { name: 'Archived threads' }).waitFor();
  assert.equal(await sidebar.getByRole('link', { name: 'Renamed thread', exact: true }).count(), 0);
  await page.getByRole('button', { name: 'Undo' }).click();
  await sidebar.getByRole('region', { name: 'Pinned' }).getByRole('link', { name: 'Renamed thread', exact: true }).waitFor();

  await choose('New thread');
  await page.getByRole('heading', { name: 'Start a conversation' }).waitFor();
});

test('sidebar movement follows the motion preference without delaying focus', { timeout: 30_000 }, async (context) => {
  const { page } = await launchWorkbench(context);
  await page.getByRole('heading', { name: 'New thread' }).waitFor();
  const main = page.locator('.workspace-body');
  const toggle = async (action: string) => {
    const button = page.getByRole('button', { name: action + ' left sidebar', exact: true });
    await button.focus();
    await button.click();
    assert.ok(await page.locator('#workbench-sidebar [aria-controls="section-sidebar"]').evaluate((node) => node === document.activeElement));
  };
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await main.evaluate((node) => {
    const animate = node.animate.bind(node);
    node.animate = (frames, options) => {
      const animation = animate(frames, options);
      if (animation.id === 'workbench-change') node.setAttribute('data-observed-motion', 'true');
      return animation;
    };
  });
  await toggle('Collapse');
  assert.equal(await main.getAttribute('data-observed-motion'), 'true');
  await main.evaluate((node) => node.removeAttribute('data-observed-motion'));
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await toggle('Expand');
  assert.equal(await main.getAttribute('data-observed-motion'), null);
});

test('the eyes on a new conversation follow the pointer and blink', { timeout: 40_000 }, async (context) => {
  const { page } = await launchWorkbench(context);
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await page.getByRole('button', { name: 'New thread', exact: true }).click();
  await page.getByRole('heading', { name: 'Start a conversation' }).waitFor();
  const eyes = page.locator('[data-gaze]');
  const mark = (await page.locator('svg:has([data-gaze])').boundingBox())!;
  const middle = { x: mark.x + mark.width / 2, y: mark.y + mark.height / 2 };
  // Where the eyes are sent for a pointer at this spot. The event is sent and read in one step, so that the
  // real cursor, wherever it happens to be over the window, cannot move them in between.
  const gaze = (x: number, y: number) => eyes.evaluate((node: SVGGElement, at) => {
    window.dispatchEvent(new PointerEvent('pointermove', { clientX: at.x, clientY: at.y }));
    const [, horizontal = '0', vertical = '0'] = /translate\((-?[\d.e-]+)px, (-?[\d.e-]+)px\)/.exec(node.style.transform) ?? [];
    return { x: Number(horizontal), y: Number(vertical) };
  }, { x, y });
  const right = await gaze(middle.x + 300, middle.y);
  assert.ok(right.x > 1 && Math.abs(right.y) < 0.5, JSON.stringify(right));
  const left = await gaze(middle.x - 300, middle.y);
  assert.ok(left.x < -1, JSON.stringify(left));
  const up = await gaze(middle.x, middle.y - 300);
  assert.ok(up.y < -1 && Math.abs(up.x) < 0.5, JSON.stringify(up));
  const blink = () => eyes.locator('g').evaluate((node) => getComputedStyle(node).animationName);
  assert.equal(await blink(), 'spirit-idle-blink');

  // With motion turned down the eyes rest and stay open.
  await page.emulateMedia({ reducedMotion: 'reduce' });
  assert.deepEqual(await gaze(middle.x + 300, middle.y), { x: 0, y: 0 });
  assert.equal(await blink(), 'none');
});

test('the model picker lists only providers that can answer and leads to adding more', { timeout: 40_000 }, async (context) => {
  const { page } = await launchWorkbench(context);
  await page.getByRole('button', { name: 'New thread', exact: true }).click();
  const model = page.getByRole('button', { name: 'Model', exact: true });
  // With nothing set up there is still a way in, to where more are added.
  await model.click();
  const agents = page.getByRole('tablist', { name: 'Agents' }).getByRole('tab');
  assert.deepEqual(await agents.evaluateAll((tabs) => tabs.map((tab) => tab.getAttribute('aria-label'))), ['Mock']);
  await page.getByRole('dialog', { name: 'Model' }).getByRole('link', { name: 'Add providers' }).click();
  await page.getByRole('heading', { name: 'Providers', level: 1 }).waitFor();
});

test('the side pane fills the window up to the left sidebar and comes back', { timeout: 40_000 }, async (context) => {
  const { application, page } = await launchWorkbench(context);
  const resize = async (width: number, height: number) => {
    await application.evaluate(({ BrowserWindow }, size) => BrowserWindow.getAllWindows()[0]?.setContentSize(size.width, size.height), { width, height });
    await page.waitForFunction((size) => window.innerWidth === size.width, { width });
  };
  await resize(1280, 800);
  const composer = page.getByRole('region', { name: 'Message composer' });
  await page.getByRole('button', { name: 'New thread', exact: true }).click();
  await composer.getByRole('textbox', { name: 'Message' }).fill('Long line\n'.repeat(45).trim());
  await composer.getByRole('button', { name: 'Send message', exact: true }).click();
  await page.getByRole('status').filter({ hasText: 'Response complete.' }).waitFor();

  const pane = sidePane(page);
  const main = page.locator('.workspace-main');
  const divider = page.getByRole('separator', { name: 'Resize right sidebar' });
  const fullButton = pane.getByRole('button', { name: 'Full view', exact: true });
  const exitButton = pane.getByRole('button', { name: 'Exit full view' });
  const width = () => pane.evaluate((element) => element.getBoundingClientRect().width);
  const inert = () => main.evaluate((element) => element.hasAttribute('inert'));
  const log = page.getByRole('log', { name: 'Agent conversation' });
  await log.hover();
  await page.mouse.wheel(0, -300);
  await delay(300);
  const scrolled = await log.evaluate((element) => element.scrollTop);
  const docked = await width();

  const sidebarEdge = await page.locator('#workbench-sidebar').evaluate((element) => element.getBoundingClientRect().width);
  const sidebar = page.getByRole('region', { name: 'Home sidebar' });
  const sidebarInert = () => sidebar.evaluate((element) => element.hasAttribute('inert'));
  // Records the slides the pane plays, which only a pointer starts.
  await page.evaluate(() => {
    const slides = (window as unknown as { slides: number });
    slides.slides = 0;
    const animate = Element.prototype.animate;
    Element.prototype.animate = function (frames, options) {
      if (this.id === 'home-utility' && Array.isArray(frames) && frames.some((frame) => 'clipPath' in frame)) slides.slides++;
      return animate.call(this, frames, options);
    };
  });
  const slides = () => page.evaluate(() => (window as unknown as { slides: number }).slides);
  const settled = () => page.waitForFunction(() => !document.getElementById('home-utility')?.getAnimations().length
    && !document.querySelector('.pane-edge'));
  const focused = (button: Locator) => button.and(page.locator(':focus')).waitFor();
  const leftDivider = page.getByRole('separator', { name: 'Resize left sidebar' });
  await fullButton.press('Enter');
  await focused(exitButton);
  assert.equal(await width(), 1280 - sidebarEdge);
  assert.equal(await inert(), true);
  // The section sidebar stays in view and usable. Its divider would lie on the pane's, so it goes.
  assert.equal(await sidebarInert(), false);
  assert.equal(await leftDivider.count(), 0);
  // Shut the sidebar and the pane reaches the rail, leaving the toggle in view to bring it back.
  await page.getByRole('button', { name: 'Collapse left sidebar' }).click();
  assert.equal(await width(), 1280);
  const toolbarEnd = await page.locator('.sidebar-toolbar').evaluate((element) => element.getBoundingClientRect().right);
  const tabsStart = await page.locator('#home-utility [data-slot="pane-header"] button').first()
    .evaluate((element) => element.getBoundingClientRect().left);
  assert.ok(tabsStart >= toolbarEnd, `pane header starts at ${tabsStart}, under the toolbar ending at ${toolbarEnd}`);
  await page.getByRole('button', { name: 'Expand left sidebar' }).click({ timeout: 2000 });
  assert.equal(await width(), 1280 - sidebarEdge);
  await exitButton.focus();
  await page.keyboard.press('Escape');
  await focused(fullButton);
  await leftDivider.waitFor();
  assert.equal(await width(), docked);
  assert.equal(await inert(), false);
  assert.equal(await log.evaluate((element) => element.scrollTop), scrolled);
  assert.equal(await slides(), 0);

  await fullButton.click();
  await exitButton.waitFor();
  assert.equal(await slides(), 1);
  await settled();
  await exitButton.click();
  await fullButton.waitFor();
  assert.equal(await slides(), 2);
  await settled();
  assert.equal(await width(), docked);
  // A press during a slide is not lost.
  await fullButton.click();
  await exitButton.click();
  await fullButton.waitFor();
  await page.waitForFunction((expected) => document.getElementById('home-utility')?.getBoundingClientRect().width === expected, docked);

  await divider.press('End');
  await exitButton.waitFor();
  await divider.press('Enter');
  await fullButton.waitFor();
  assert.equal(await width(), docked);

  const drag = async (x: number) => {
    const box = await divider.boundingBox();
    assert.ok(box);
    await page.mouse.move(box.x + box.width / 2, box.y + 300);
    await page.mouse.down();
    await page.mouse.move(x, box.y + 300, { steps: 8 });
    await page.mouse.up();
  };
  // The pane follows the pointer past its widest docked width, and says when letting go will fill.
  const hint = page.getByText('Release for full view');
  const hold = async (x: number) => {
    const box = await divider.boundingBox();
    assert.ok(box);
    await page.mouse.move(box.x + box.width / 2, box.y + 300);
    await page.mouse.down();
    await page.mouse.move(x, box.y + 300, { steps: 8 });
  };
  const widest = 1280 - sidebarEdge - 360;
  await hold(sidebarEdge + 250);
  assert.ok(Math.abs(await width() - (1280 - sidebarEdge - 250)) <= 6);
  assert.ok(await width() > widest);
  assert.equal(await hint.count(), 0);
  await page.mouse.move(sidebarEdge + 100, 300);
  await hint.waitFor();
  // Let go short of that and the pane settles back to the widest width.
  await page.mouse.move(sidebarEdge + 250, 300);
  await hint.waitFor({ state: 'detached' });
  await page.mouse.up();
  await page.waitForFunction((expected) => document.getElementById('home-utility')?.getBoundingClientRect().width === expected, widest);
  assert.equal(await inert(), false);

  await drag(sidebarEdge + 100);
  await exitButton.waitFor();
  assert.equal(await width(), 1280 - sidebarEdge);
  await drag(700);
  await fullButton.waitFor();
  assert.ok(Math.abs(await width() - 580) <= 6);

  // With the sidebar in view another thread can be opened, and full view stays.
  await fullButton.click();
  await exitButton.waitFor();
  await page.getByRole('button', { name: 'New thread', exact: true }).click();
  await page.getByRole('textbox', { name: 'Message' }).waitFor({ state: 'attached' });
  await exitButton.waitFor();
  assert.equal(await width(), 1280 - sidebarEdge);
  await exitButton.click();
  await fullButton.waitFor();

  // Escape closes an open menu before it leaves full view.
  await fullButton.click();
  await pane.getByRole('button', { name: 'Add to the side pane' }).click();
  await page.getByRole('menuitem', { name: 'Files' }).waitFor();
  await page.keyboard.press('Escape');
  await page.getByRole('menuitem', { name: 'Files' }).waitFor({ state: 'hidden' });
  assert.equal(await exitButton.isVisible(), true);

  // A window too narrow to dock the pane ends full view, and it does not come back.
  await resize(900, 700);
  assert.equal(await inert(), false);
  assert.equal(await fullButton.count(), 0);
  await resize(1280, 800);
  await fullButton.waitFor();
  assert.equal(await inert(), false);

  // A very wide window stops the divider at the widest width that can be saved. A draft keeps
  // its width in the layout store, which refuses a wider one, and everything with it, next launch.
  // The emulated viewport outlasts real window resizes, so this stays last.
  await page.getByRole('button', { name: 'New thread', exact: true }).click();
  await page.setViewportSize({ width: 2560, height: 800 });
  // The splitter measures itself again before the divider is where it looks.
  await delay(300);
  await drag(500);
  await settled();
  assert.equal(await width(), 1600);
  assert.equal(await page.evaluate(() => Object.values(localStorage)
    .map((value) => (JSON.parse(value) as { state?: { sidebarWidths?: { right?: number } } }).state?.sidebarWidths?.right)
    .find((right) => right !== undefined)), 1600);
});

test('a narrow window keeps the composer and the side pane on screen', { timeout: 40_000 }, async (context) => {
  const { application, page } = await launchWorkbench(context);
  const composer = page.getByRole('region', { name: 'Message composer' });
  const utility = page.getByRole('complementary', { name: 'Additional windows' });
  await page.getByRole('button', { name: 'New thread', exact: true }).click();
  await composer.getByRole('textbox', { name: 'Message' }).fill('Long line\n'.repeat(45).trim());
  await composer.getByRole('button', { name: 'Send message', exact: true }).click();
  await page.getByRole('status').filter({ hasText: 'Response complete.' }).waitFor();
  for (const [width, height] of [[760, 560], [959, 700], [1180, 770]] as const) {
    await application.evaluate(({ BrowserWindow }, size) => BrowserWindow.getAllWindows()[0]?.setContentSize(size.width, size.height), { width, height });
    await page.waitForFunction((size) => window.innerWidth === size.width && window.innerHeight === size.height, { width, height });
    const input = await composer.boundingBox();
    const pane = await utility.boundingBox();
    assert.ok(input && pane);
    assert.ok(input.y + input.height <= height, `composer ends at ${input.y + input.height} in a ${width}x${height} window`);
    // The pane stays on the right: docked in a wide window, over the conversation in a narrow one.
    assert.ok(pane.y <= 1 && Math.abs(pane.height - height) <= 1 && Math.abs(pane.x + pane.width - width) <= 1 && pane.x > 48,
      `side pane ${pane.x},${pane.y} ${pane.width}x${pane.height} in a ${width}x${height} window`);
    assert.equal(await page.evaluate(() => document.documentElement.scrollHeight), height);
  }
  await application.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0]?.setContentSize(760, 560));
  await page.waitForFunction(() => window.innerWidth === 760);
  await utility.getByRole('button', { name: 'Collapse right sidebar' }).click();
  await utility.waitFor({ state: 'hidden' });
  await composer.getByRole('textbox', { name: 'Message' }).click();
  await page.getByRole('button', { name: 'Expand right sidebar' }).click();
  await utility.waitFor();

  await page.setViewportSize({ width: 1800, height: 900 });
  const wide = await composer.boundingBox();
  const turn = await page.getByRole('article', { name: 'Conversation turn' }).boundingBox();
  assert.ok(wide && turn);
  assert.equal(wide.width, 768);
  assert.equal(turn.width, wide.width);
  assert.equal(turn.x, wide.x);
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
  assert.equal(await card.evaluate((element) => element.contains(document.activeElement)), false);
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
  assert.match(await header.innerText(), /^Read 1 file, edited 1 file\s+\+2 −1$/);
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
  assert.match(await activity.innerText(), /^Read 1 file, edited 1 file, ran 1 command\s+\+2 −1(\s+\d+s)?$/);
  assert.equal(await log.locator('[data-live]').count(), 0);
  assert.equal(await activity.getAttribute('aria-expanded'), 'true');
  const runRow = timeline.getByRole('button', { name: /^Run tests.*Completed$/ });
  assert.equal(await runRow.getAttribute('aria-expanded'), 'false');
  await timeline.getByRole('button', { name: /^Edit sample test.*Completed$/ }).press('Enter');
  await runRow.press('Enter');
  await timeline.getByLabel('Shell details').waitFor();
  // Call icons start where the reply does, and thoughts where the calls' words do.
  const left = async (target: Locator) => (await target.boundingBox())!.x;
  const edge = await left(log.locator('.markdown-reply').last());
  for (const [target, inset] of [[runRow.locator('svg').first(), 0], [timeline.getByText(/only fails on a second run/), 24]] as const) {
    assert.ok(Math.abs(await left(target) - edge - inset) <= 1, `starts at ${await left(target)}, the reply at ${edge}`);
  }
  assert.equal(await timeline.locator('.ui-status').count(), 0);
  // Rows end at their status and diff lines are one text line tall.
  const editRow = timeline.getByRole('button', { name: /^Edit sample test/ });
  assert.ok(await editRow.evaluate((row) => row.getBoundingClientRect().right - row.lastElementChild!.getBoundingClientRect().right) < 12);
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
  await files.getByRole('button', { name: 'Collapse right sidebar' }).click();
  await page.getByRole('textbox', { name: 'Message' }).fill('Fix it again');
  await page.getByRole('button', { name: 'Send message' }).click();
  await card.getByRole('button', { name: 'Allow once' }).focus();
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
  assert.equal(await composer.locator('.stop-symbol').evaluate((node) => getComputedStyle(node).opacity), '1');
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

test('control icon masks load under the content security policy', { timeout: 30_000 }, async (context) => {
  const { page } = await launchWorkbench(context);
  const blocked: string[] = [];
  page.on('console', (message) => { if (message.text().includes('img-src')) blocked.push(message.text().slice(0, 100)); });
  // A thread's scenario select asks for the chevron mask even though the trigger hides it.
  await page.getByRole('button', { name: 'New thread', exact: true }).click();
  await page.getByRole('textbox', { name: 'Message' }).fill('Icons');
  await page.getByRole('button', { name: 'Send message', exact: true }).click();
  await page.getByRole('combobox', { name: 'Scenario' }).click();
  await page.getByRole('option', { name: 'Reply', exact: true }).waitFor();

  // Most masks have no control on screen, so load each one the way a stylesheet would.
  const unloaded = await page.evaluate(async () => {
    const failed: string[] = [];
    for (const name of ['chevron', 'check', 'minus', 'plus', 'x']) {
      const value = getComputedStyle(document.documentElement).getPropertyValue('--ui-icon-' + name);
      const image = new Image();
      image.src = /url\(\s*(["']?)(.*?)\1\s*\)/s.exec(value)?.[2] ?? '';
      await image.decode().catch(() => failed.push(name));
    }
    return failed;
  });
  assert.deepEqual(unloaded, []);
  assert.deepEqual(blocked, []);
});

test('shortcuts run actions, show as hints and can be changed in Settings', { timeout: 60_000 }, async (context) => {
  const [projectId, sessionId, secondId] = [randomUUID(), randomUUID(), randomUUID()];
  const { application, page, relaunch } = await launchWorkbench(context, false, false, { prepareProfile: filesProfile(projectId, sessionId, secondId) });
  await application.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0]?.setContentSize(1280, 800));
  await openThread(page, 'Files conversation', 'saved draft');
  const mod = process.platform === 'darwin' ? 'Meta' : 'Control';
  const press = (keys: string, on: Page = page) => on.keyboard.press(mod + '+' + keys);
  const pane = sidePane(page);

  await press('b');
  await page.getByRole('button', { name: 'Expand left sidebar' }).waitFor();
  await press('b');
  await page.getByRole('button', { name: 'Collapse left sidebar' }).waitFor();

  await press('Alt+b');
  await page.getByRole('button', { name: 'Expand right sidebar' }).waitFor();
  const tabs = pane.getByRole('tablist', { name: 'Open tabs' });
  await press('Shift+d');
  await tabs.getByRole('tab', { name: 'Changes', exact: true, selected: true }).waitFor();
  await press('Shift+e');
  await tabs.getByRole('tab', { name: 'Files', selected: true }).waitFor();
  const count = await tabs.getByRole('tab').count();
  await press('Alt+t');
  await tabs.getByRole('tab').nth(count).waitFor();
  assert.equal(await tabs.getByRole('tab').count(), count + 1);
  await press('Alt+w');
  await tabs.getByRole('tab').nth(count).waitFor({ state: 'detached' });
  assert.equal(await tabs.getByRole('tab').count(), count);
  await pane.getByRole('button', { name: 'Add to the side pane' }).click();
  await page.getByRole('menuitem', { name: 'Files' }).waitFor();
  await page.keyboard.press('Escape');

  await press('Shift+s');
  await page.getByRole('button', { name: 'Summary', exact: true, expanded: true }).waitFor();
  await press('Shift+s');
  await page.getByRole('button', { name: 'Thread actions' }).click();
  await page.getByRole('menuitem', { name: 'Review changes' }).waitFor();
  await page.keyboard.press('Escape');

  await press('k');
  const search = page.getByRole('dialog', { name: 'Search' });
  await search.getByRole('combobox').fill('focus message');
  await search.getByRole('option', { name: 'Focus message box' }).waitFor();
  await page.keyboard.press('Enter');
  const message = page.getByRole('textbox', { name: 'Message' });
  await search.waitFor({ state: 'hidden' });
  await message.and(page.locator(':focus')).waitFor();
  await press('n');
  await page.getByRole('heading', { name: 'Start a conversation' }).waitFor();
  await press('Shift+m');
  await page.getByRole('combobox', { name: 'Search agents or models' }).waitFor();
  await page.keyboard.press('Escape');
  await page.getByRole('combobox', { name: 'Search agents or models' }).waitFor({ state: 'hidden' });
  await press('Shift+o');
  await page.getByRole('option', { name: 'No project', exact: true }).waitFor();
  await page.keyboard.press('Escape');
  await press('Shift+BracketRight');
  await message.waitFor();
  await press('BracketLeft');
  await page.getByRole('heading', { name: 'Start a conversation' }).waitFor();

  await press('Slash');
  await page.getByRole('heading', { name: 'Shortcuts', exact: true }).waitFor();
  const change = (label: string) => page.getByRole('button', { name: new RegExp('^Change shortcut for ' + label + ',') });
  await change('Toggle left sidebar').click();
  await press('c');
  await page.getByRole('alert').filter({ hasText: 'kept for the system' }).waitFor();
  await change('Toggle left sidebar').click();
  await press('k');
  await page.getByRole('alert').filter({ hasText: 'is used by Search' }).waitFor();
  await page.getByRole('button', { name: 'Move it here' }).click();
  await page.getByRole('button', { name: /^Change shortcut for Search, not set/ }).waitFor();
  await press('k');
  await page.getByRole('button', { name: 'Expand left sidebar' }).waitFor();
  assert.equal(await page.getByRole('dialog', { name: 'Search' }).count(), 0);
  await press('k');

  const after = await relaunch();
  await after.getByRole('link', { name: 'Settings', exact: true }).click();
  await after.getByRole('navigation', { name: 'Settings pages' }).getByRole('link', { name: 'Shortcuts' }).click();
  await after.getByRole('button', { name: /^Change shortcut for Search, not set/ }).waitFor();
  await after.getByRole('button', { name: 'Reset shortcut for Search' }).click();
  await after.getByRole('button', { name: /^Change shortcut for Toggle left sidebar, not set/ }).waitFor();
  await after.getByRole('button', { name: 'Reset all' }).click();
  await press('b', after);
  await after.getByRole('button', { name: 'Expand left sidebar' }).waitFor();
});

test('Claude Code advertises its models, and receives every project root', { timeout: 40_000 }, async (context) => {
  const { application, page, workspace } = await launchWorkbench(context, false, false, { claude: true });
  const shared = path.join(workspace, 'shared');
  await mkdir(shared);
  await application.evaluate(({ dialog }, folders) => {
    dialog.showOpenDialog = async () => ({ canceled: false, filePaths: folders });
  }, [workspace, shared]);

  const button = (name: string) => page.getByRole('button', { name, exact: true });
  const log = page.getByRole('log', { name: 'Agent conversation' });
  await button('Add project').click();
  await page.getByRole('textbox', { name: 'Project name' }).fill('Claude workspace');
  await button('Add folders').click();
  await button('Create project').click();
  await page.getByRole('heading', { name: 'Claude workspace', level: 1 }).waitFor();

  await button('New thread').click();
  await button('Model').getByText('Claude Code default', { exact: true }).waitFor();
  await button('Model').click();
  assert.equal(await page.getByRole('tab', { name: 'Claude Code', exact: true }).getAttribute('aria-selected'), 'true');
  const search = page.getByRole('combobox', { name: 'Search agents or models' });
  await search.fill('claude code haiku');
  const results = page.getByRole('listbox', { name: 'Search results' }).getByRole('option');
  await results.filter({ hasText: 'Haiku' }).waitFor();
  assert.equal(await results.count(), 1);
  await search.press('Enter');
  const effort = page.getByRole('slider', { name: 'Effort', exact: true });
  await effort.and(page.locator('[aria-valuetext="Default, Current"]')).waitFor();
  await chooseEffort(effort, 'Medium');
  await button('Use model').click();
  await button('Model').getByText('Haiku', { exact: true }).waitFor();
  // The picker cross-fades, so the choice on its way out is briefly in the button too.
  await button('Model').locator('.picker-choice:not([aria-hidden="true"]) img[src*="claude"]').evaluate((image: HTMLImageElement) => image.decode());
  await page.getByRole('textbox', { name: 'Message' }).fill('workspace');
  await button('Send message').click();
  await log.getByText('Claude Code turn 1. Workspace: workspace, shared. Model: haiku. Effort: medium', { exact: true }).waitFor();
  await page.getByText('Response complete.', { exact: true }).waitFor();
  await page.getByRole('heading', { name: 'Multi-folder Workspace Setup', exact: true }).waitFor();
  assert.equal(await log.getByRole('article').count(), 1);
});

test('Claude access levels, plan approval and the size notice work in a thread', { timeout: 40_000 }, async (context) => {
  const { application, page, workspace } = await launchWorkbench(context, false, false, { claude: true });
  await application.evaluate(({ dialog }, folder) => {
    dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [folder] });
  }, workspace);
  const button = (name: string) => page.getByRole('button', { name, exact: true });
  const log = page.getByRole('log', { name: 'Agent conversation' });
  const access = page.getByRole('combobox', { name: 'Access', exact: true });
  const chooseAccess = async (name: string) => {
    await access.and(page.locator(':enabled')).click();
    await page.getByRole('option', { name: new RegExp('^' + name) }).click();
    await access.getByText(name, { exact: true }).waitFor();
  };
  const prompt = async (message: string) => {
    await page.getByRole('textbox', { name: 'Message' }).fill(message);
    await button('Send message').click();
  };

  await button('Add project').click();
  await page.getByRole('textbox', { name: 'Project name' }).fill('Mode workspace');
  await button('Add folders').click();
  await button('Create project').click();
  await page.getByRole('heading', { name: 'Mode workspace', level: 1 }).waitFor();
  await button('New thread').click();
  await button('Model').getByText('Claude Code default', { exact: true }).waitFor();
  await access.getByText('Ask', { exact: true }).waitFor();
  // Plan is a switch of its own: turning it on and off leaves the access level as it was.
  const planChip = button('Turn off Plan mode');
  await chooseAccess('Accept edits');
  await togglePlan(page);
  await planChip.waitFor();
  await access.getByText('Accept edits', { exact: true }).waitFor();
  await planChip.click();
  await planChip.waitFor({ state: 'detached' });
  await access.getByText('Accept edits', { exact: true }).waitFor();
  await chooseAccess('Ask');
  await togglePlan(page);
  await planChip.waitFor();

  // Each level has its own icon and color, and the chosen one is marked by its color, not a tick.
  await access.and(page.locator('[data-tone="neutral"]')).waitFor();
  await access.click();
  const rows = page.getByRole('option');
  assert.deepEqual(await rows.evaluateAll((elements) => elements.map((element) =>
    [element.getAttribute('data-tone'), element.querySelectorAll('svg').length])),
  [['neutral', 1], ['violet', 1], ['caution', 1], ['danger', 1]]);
  // The default model has no auto mode, so that level says it asks.
  await page.getByRole('option', { name: /^Auto · asks/ }).waitFor();
  await page.keyboard.press('Escape');

  // A later model choice must not drop planning.
  await button('Model').click();
  await page.getByRole('option', { name: 'Haiku', exact: true }).click();
  await button('Use model').click();
  await button('Model').getByText('Haiku', { exact: true }).waitFor();
  await planChip.waitFor();

  await prompt('approve plan');
  const card = page.getByRole('region', { name: 'Approval required' });
  await card.getByRole('heading', { name: 'Start on this plan?', exact: true }).waitFor();
  await card.getByLabel('Plan', { exact: true }).getByRole('listitem').filter({ hasText: 'Second' }).waitFor();
  await card.getByRole('button', { name: 'Keep planning', exact: true }).waitFor();
  await card.getByRole('button', { name: 'Approve plan', exact: true }).click();
  await log.getByText(/Permission outcome: exit-plan-default/).waitFor();
  await planChip.waitFor({ state: 'detached' });
  await access.getByText('Ask', { exact: true }).waitFor();

  // An edit inside the project is shown as its change, and can raise the thread to Accept edits.
  await prompt('approve edit');
  await card.getByRole('heading', { name: 'Edit this file?', exact: true }).waitFor();
  await card.getByLabel('Changes', { exact: true }).filter({ hasText: 'changed' }).waitFor();
  await card.getByRole('button', { name: 'Allow all edits', exact: true }).click();
  await log.getByText(/Edit outcome: allow/).waitFor();
  await access.getByText('Accept edits', { exact: true }).waitFor();
  await chooseAccess('Ask');

  await prompt('approve huge');
  await log.getByText('Request denied: too large to show', { exact: true }).waitFor();
  await log.getByText(/up to 64 KB, so it denied the request\. Nothing was run\./).waitFor();
  // At Accept edits, Yokai answers for an edit inside the project, so no card is needed at any size.
  await chooseAccess('Accept edits');
  await prompt('approve huge');
  await log.getByText(/Permission outcome: allow/).waitFor();
});

test('images and text files go with a message, from the picker, a paste or a drop', { timeout: 40_000 }, async (context) => {
  const { application, page, workspace } = await launchWorkbench(context, false, false, { claude: true });
  await application.evaluate(({ dialog }, folder) => {
    dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [folder] });
  }, workspace);
  const button = (name: string) => page.getByRole('button', { name, exact: true });
  const composer = page.getByRole('region', { name: 'Message composer' });
  const waiting = composer.getByRole('list', { name: 'Attachments' });
  const log = page.getByRole('log', { name: 'Agent conversation' });
  const pixel = await page.screenshot({ clip: { x: 60, y: 0, width: 220, height: 140 } });

  await button('Add project').click();
  await page.getByRole('textbox', { name: 'Project name' }).fill('Attachment workspace');
  await button('Add folders').click();
  await button('Create project').click();
  await page.getByRole('heading', { name: 'Attachment workspace', level: 1 }).waitFor();
  await button('New thread').click();
  await button('Model').getByText('Claude Code default', { exact: true }).waitFor();

  const clip = (await button('Add').locator('svg').boundingBox())!;
  const sendButton = (await button('Send message').boundingBox())!;
  assert.equal(clip.width, 16);
  assert.equal(clip.y + clip.height / 2, sendButton.y + sendButton.height / 2);

  // The menu's Attach files row opens the system picker.
  const chooser = page.waitForEvent('filechooser');
  await button('Add').click();
  await page.getByRole('menuitem', { name: 'Attach files', exact: true }).click();
  await chooser;

  // A message may be a file alone, from the new thread screen too.
  await composer.locator('input[type="file"]').setInputFiles({ name: 'shot.png', mimeType: 'image/png', buffer: pixel });
  await waiting.getByRole('img', { name: 'shot.png' }).waitFor();
  await button('Send message').click();
  await log.getByText(/Blocks: .*"type":"image","mimeType":"image\/png"/).waitFor();
  await log.getByRole('img', { name: 'shot.png' }).waitFor();
  assert.equal(await log.getByRole('img', { name: 'shot.png' }).evaluate((image: HTMLImageElement) => image.naturalWidth > 0), true);
  assert.equal(await button('Retry').count(), 0);
  assert.equal(await waiting.count(), 0);

  const offer = (event: 'paste' | 'drop', name: string, type: string, content: string) => page.getByRole('textbox', { name: 'Message' })
    .evaluate((node, file) => {
      const data = new DataTransfer();
      data.items.add(new File([file.content], file.name, { type: file.type }));
      node.dispatchEvent(file.event === 'paste'
        ? new ClipboardEvent('paste', { clipboardData: data, bubbles: true, cancelable: true })
        : new DragEvent('drop', { dataTransfer: data, bubbles: true, cancelable: true }));
    }, { event, name, type, content });
  await offer('drop', 'notes.md', 'text/markdown', '# Notes');
  await waiting.getByText('notes.md', { exact: true }).waitFor();
  // A file's remove button is inside its chip, at the size of any other.
  assert.equal((await button('Remove notes.md').boundingBox())!.width, 28);
  await offer('paste', 'clip.mov', 'video/quicktime', 'x');
  await composer.getByRole('alert').getByText('clip.mov not attached', { exact: true }).waitFor();
  await offer('paste', 'extra.txt', 'text/plain', 'x');
  await button('Remove extra.txt').click();
  assert.equal(await waiting.getByRole('listitem').count(), 1);

  await page.getByRole('textbox', { name: 'Message' }).fill('Read this');
  await page.getByRole('textbox', { name: 'Message' }).press('Enter');
  await log.getByText(/Attached file notes\.md:\\n\\n# Notes/).waitFor();
  await log.getByRole('list', { name: 'Attachments' }).last().getByText('notes.md', { exact: true }).waitFor();

  // A picture too large for one agent message is redrawn smaller, not refused.
  const large = await page.getByRole('textbox', { name: 'Message' }).evaluate(async (node) => {
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = 1600;
    const paint = canvas.getContext('2d')!;
    const pixels = paint.createImageData(1600, 1600);
    for (let at = 0; at < pixels.data.length; at += 65536) crypto.getRandomValues(pixels.data.subarray(at, at + 65536));
    paint.putImageData(pixels, 0, 0);
    const blob = await new Promise<Blob>((resolve) => canvas.toBlob((made) => resolve(made!), 'image/png'));
    const data = new DataTransfer();
    data.items.add(new File([blob], 'large.png', { type: 'image/png' }));
    node.dispatchEvent(new ClipboardEvent('paste', { clipboardData: data, bubbles: true, cancelable: true }));
    return blob.size;
  });
  assert.ok(large > 2_621_440);
  await waiting.getByRole('img', { name: 'large.png' }).waitFor();
  assert.match((await waiting.getByRole('listitem').getAttribute('title'))!, /large\.png · (\d+ KB|[12]\.\d MB)$/);
  await button('Send message').click();
  await log.getByRole('img', { name: 'large.png' }).waitFor();
  await log.getByText(/Blocks: .*"mimeType":"image\/jpeg"/).waitFor();
});

test('Summary shows the context and cost the agent reports', { timeout: 40_000 }, async (context) => {
  const { application, page, workspace } = await launchWorkbench(context, false, false, { claude: true });
  await application.evaluate(({ dialog }, folder) => {
    dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [folder] });
  }, workspace);
  const button = (name: string) => page.getByRole('button', { name, exact: true });

  await button('Add project').click();
  await page.getByRole('textbox', { name: 'Project name' }).fill('Meter workspace');
  await button('Add folders').click();
  await button('Create project').click();
  await page.getByRole('heading', { name: 'Meter workspace', level: 1 }).waitFor();
  await button('New thread').click();
  await button('Model').getByText('Claude Code default', { exact: true }).waitFor();
  await page.getByRole('textbox', { name: 'Message' }).fill('usage');
  await button('Send message').click();
  await page.getByRole('log', { name: 'Agent conversation' }).getByText(/Counted\./).waitFor();

  // The reading lives in the Summary card, not under the composer.
  assert.equal(await page.getByRole('button', { name: /Context \d+% used/ }).count(), 0);
  await button('Summary').click();
  const usage = page.getByRole('region', { name: 'Usage', exact: true });
  await usage.getByRole('heading').getByText('35%', { exact: true }).waitFor();
  assert.equal(await usage.getByRole('progressbar', { name: 'Context window used' }).getAttribute('aria-valuenow'), '35');
  await usage.getByText('70K of 200K tokens', { exact: true }).waitFor();
  await usage.getByTitle('By Claude Code’s count').getByText('$0.42, by Claude Code’s count', { exact: true }).waitFor();

  // Nearly full is said on the button only while the card is shut.
  await page.getByRole('textbox', { name: 'Message' }).fill('fill context');
  await button('Send message').click();
  await usage.getByRole('heading').getByText('88%', { exact: true }).waitFor();
  await button('Summary').click();
  await button('Summary, context 88% full').click();
  await button('Summary').waitFor();
});

test('Claude questions are answered or skipped from the card and kept in the reply', { timeout: 40_000 }, async (context) => {
  const { application, page, workspace } = await launchWorkbench(context, false, false, { claude: true });
  await application.evaluate(({ dialog }, folder) => {
    dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [folder] });
  }, workspace);
  const button = (name: string) => page.getByRole('button', { name, exact: true });
  const log = page.getByRole('log', { name: 'Agent conversation' });
  const card = page.getByRole('region', { name: 'Question' });
  const prompt = async (message: string) => {
    await page.getByRole('textbox', { name: 'Message' }).fill(message);
    await button('Send message').click();
  };

  await button('Add project').click();
  await page.getByRole('textbox', { name: 'Project name' }).fill('Question workspace');
  await button('Add folders').click();
  await button('Create project').click();
  await page.getByRole('heading', { name: 'Question workspace', level: 1 }).waitFor();
  await button('New thread').click();
  await button('Model').getByText('Claude Code default', { exact: true }).waitFor();

  await prompt('ask');
  await card.getByRole('heading', { name: 'Which storage?', exact: true }).waitFor();
  await card.getByText('Claude Code has a question', { exact: true }).waitFor();
  await card.getByText('1 of 2', { exact: true }).waitFor();
  assert.equal(await card.getByRole('button', { name: 'Next', exact: true }).isDisabled(), true);
  // A digit picks the option beside it.
  await card.getByRole('radio', { name: /SQLite/ }).click();
  await page.keyboard.press('2');
  assert.equal(await card.getByRole('radio', { name: /SQLite/ }).getAttribute('aria-checked'), 'false');
  await card.getByRole('radio', { name: /SQLite/ }).click();
  await card.getByRole('button', { name: 'Next', exact: true }).click();
  await card.getByRole('checkbox', { name: /Models/ }).click();
  await card.getByRole('checkbox', { name: /Commands/ }).click();
  await card.getByRole('button', { name: 'Back', exact: true }).click();
  assert.equal(await card.getByRole('radio', { name: /SQLite/ }).getAttribute('aria-checked'), 'true');
  // Typing an answer replaces a single pick.
  await card.getByRole('textbox', { name: 'Other' }).fill('A flat file');
  assert.equal(await card.getByRole('radio', { name: /SQLite/ }).getAttribute('aria-checked'), 'false');
  await card.getByRole('button', { name: 'Next', exact: true }).click();
  await card.getByRole('button', { name: 'Send answers', exact: true }).click();
  await log.getByText(/"Which storage\?":"A flat file","What should be cached\?":"Models, Commands"/).waitFor();
  await log.getByText('You answered', { exact: true }).waitFor();
  await log.getByText('Models, Commands', { exact: true }).waitFor();

  await prompt('ask');
  await card.getByRole('radio', { name: /SQLite/ }).press('Escape');
  await log.getByText('You skipped. Claude carries on without an answer.', { exact: true }).waitFor();

  await prompt('ask twins');
  await log.getByText('Claude Code asked questions Yokai can’t show in full, so Yokai declined them.', { exact: true }).waitFor();
});


test('settings shape a new thread and a queued message, and clear trust and history', { timeout: 45_000 }, async (context) => {
  const { application, page, workspace } = await launchWorkbench(context, false, true);
  await application.evaluate(({ dialog, shell }, folder) => {
    dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [folder] });
    shell.showItemInFolder = () => {};
  }, workspace);
  const button = (name: string) => page.getByRole('button', { name, exact: true });
  const log = page.getByRole('log', { name: 'Agent conversation' });
  const input = page.getByRole('textbox', { name: 'Message' });
  const pages = page.getByRole('navigation', { name: 'Settings pages' });
  const openSettings = async (name: string) => {
    await page.getByRole('link', { name: 'Settings', exact: true }).click();
    await pages.getByRole('link', { name, exact: true }).click();
    await page.getByRole('heading', { name, level: 1 }).waitFor();
  };
  const choose = async (label: string, option: string) => {
    await page.getByRole('combobox', { name: label, exact: true }).click();
    await page.getByRole('option', { name: option, exact: true }).click();
  };

  await openSettings('Instructions');
  const commitPrompt = page.getByRole('textbox', { name: 'Commit message prompt' });
  const standard = await commitPrompt.inputValue();
  assert.match(standard, /^Write a Git commit message/);
  await commitPrompt.fill('Use Conventional Commits.');
  await commitPrompt.blur();
  await button('Use the default').waitFor();
  await openSettings('General');
  await openSettings('Instructions');
  assert.equal(await commitPrompt.inputValue(), 'Use Conventional Commits.');
  await button('Use the default').click();
  await button('Use the default').waitFor({ state: 'detached' });
  assert.equal(await commitPrompt.inputValue(), standard);
  await openSettings('Permissions');
  await choose('Access level for new threads', 'Accept edits');
  await openSettings('General');
  await page.getByRole('radio', { name: 'Queue' }).click();
  await page.getByRole('switch', { name: 'Confirm before deleting a thread' }).click();
  // Found from any page, and changed where it is found.
  const settingsSearch = page.getByRole('searchbox', { name: 'Search settings' });
  await page.keyboard.press('/');
  assert.equal(await settingsSearch.evaluate((element) => element === document.activeElement), true);
  assert.equal(await settingsSearch.inputValue(), '');
  await settingsSearch.fill('theme');
  await page.getByRole('radio', { name: 'Light' }).click();
  await page.locator('html[data-theme="light"]').waitFor();
  // A color theme tints the surfaces and fills the primary button, in either mode.
  await page.getByRole('radio', { name: 'Matcha' }).click();
  await page.locator('html[data-palette="matcha"]').waitFor();
  assert.equal(await page.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue('--color-primary').trim()), '#c5d86d');
  await page.getByRole('radio', { name: 'Ink' }).click();
  await page.locator('html[data-palette="ink"]').waitFor();

  await page.getByRole('link', { name: 'Home', exact: true }).click();
  await button('Add project').click();
  await page.getByRole('textbox', { name: 'Project name' }).fill('Settings workspace');
  await button('Add folders').click();
  await button('Create project').click();
  await page.getByRole('heading', { name: 'Settings workspace', level: 1 }).waitFor();
  await button('New thread').click();
  await page.getByRole('combobox', { name: 'Access', exact: true }).getByText('Accept edits', { exact: true }).waitFor();
  await input.fill('pause');
  await button('Send message').click();
  await button('Stop response').waitFor();
  await input.fill('show mode');
  await input.press('Enter');
  await page.getByText('Queued: show mode').waitFor();
  await button('Remove queued message').waitFor();
  // The queued message is sent once the turn it waited for has completed.
  await log.getByText(/Active mode is workspace-write/).waitFor();
  assert.equal(await page.getByText(/^Queued/).count(), 0);

  await openSettings('Privacy and data');
  await button('Export: Export threads').click();
  await page.getByText('Exported 1 threads.').waitFor();
  const exported = (await readdir(workspace)).find((name) => name.startsWith('Yokai threads'));
  assert.ok(exported);
  const [file] = await readdir(path.join(workspace, exported));
  assert.match(await readFile(path.join(workspace, exported, file!), 'utf8'), /Active mode is workspace-write/);

  await openSettings('Permissions');
  const revoke = page.getByRole('button', { name: `Revoke ${workspace}`, exact: true });
  await revoke.click();
  await page.getByRole('dialog', { name: 'Revoke trust?' }).getByRole('button', { name: 'Revoke', exact: true }).click();
  await revoke.waitFor({ state: 'detached' });

  await openSettings('About');
  await button('Copy diagnostics').click();
  await page.getByRole('status').filter({ hasText: 'Copied' }).waitFor({ state: 'attached' });
  const diagnostics = await application.evaluate(({ clipboard }) => clipboard.readText());
  assert.ok(!diagnostics.includes(workspace) && !diagnostics.includes('show mode'));

  await openSettings('Privacy and data');
  const asked = application.waitForEvent('window');
  await button('Delete: Delete all threads').click();
  const confirm = await asked;
  await confirm.getByRole('button', { name: /^Delete/ }).click();
  await page.getByText('Deleted 1 threads.').waitFor();

  // A project's override wins over the default, and Reset all settings drops both.
  await openSettings('Projects');
  await page.getByRole('main').getByRole('button', { name: /^Settings workspace/ }).click();
  await choose('Access level', 'Auto');
  await page.getByRole('link', { name: 'Home', exact: true }).click();
  await button('New thread').click();
  await page.getByRole('combobox', { name: 'Access', exact: true }).getByText('Auto', { exact: true }).waitFor();
  await openSettings('About');
  const reset = application.waitForEvent('window');
  await button('Reset: Reset all settings').click();
  await (await reset).getByRole('button', { name: /^Reset/ }).click();
  await page.getByText('Settings are back to their defaults.').waitFor();
  await page.locator('html[data-theme="dark"]').waitFor();
  await page.getByRole('link', { name: 'Home', exact: true }).click();
  await button('New thread').click();
  await page.getByRole('combobox', { name: 'Access', exact: true }).getByText('Ask', { exact: true }).waitFor();
});
