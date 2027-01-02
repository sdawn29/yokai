import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { chmod, copyFile, mkdir, mkdtemp, realpath, rm, writeFile } from 'node:fs/promises';
import { setTimeout as delay } from 'node:timers/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import type { TestContext } from 'node:test';
import { _electron as electron } from 'playwright-core';
import type { ElectronApplication, Locator, Page } from 'playwright-core';
import { claudeCli, codexCli, cursorAcp, grokAcp, lmStudioConfig, ollamaConfig, setupConfig } from '../../src/config/constants';

/** A Yokai.app to test in place of the source, such as `dist/Yokai.app`. */
const packagedApp = process.env.YOKAI_APP;

export async function launchWorkbench(context: TestContext, useGrokFixture: boolean | 'mcp' = false, useCodexFixture = false, localModels: {
  ollamaPort?: number; lmStudioPort?: number; settingsMode?: boolean; editableLmStudio?: boolean; editableCodex?: boolean; editableClaude?: boolean; claude?: boolean; cursor?: boolean; askTrust?: boolean; toolsOnly?: boolean; terminal?: boolean;
  /** A real shell for terminals, with an empty home, in place of the plain one that says nothing of its commands. */
  shell?: string;
  /** False leaves Home as a first launch has it, with the side pane shut. */
  paneOpen?: boolean; prepareProfile?: (profile: string) => Promise<void>;
  /** Code for `inService`, run in the service before it starts, as a test cannot reach into that process. */
  service?: string;
} = {},
) {
  const { ollamaPort, lmStudioPort, settingsMode, prepareProfile } = localModels;
  // A packaged app ignores -r, and without its stand-ins such a test would reach the real Keychain.
  if (packagedApp && localModels.service) throw new Error('This test cannot run against a packaged app.');
  const profile = await realpath(await mkdtemp(path.join(tmpdir(), 'yokai-desktop-')));
  const workspace = path.join(profile, 'workspace');
  const fixtures = [
    { config: grokAcp, provider: 'grok', enabled: useGrokFixture },
    { config: codexCli, provider: 'codex', enabled: useCodexFixture },
  ];
  const executables: Record<string, string> = {};
  // Every Yokai that starts deletes the review copies in its temporary folder, so each has one of its own.
  const temporary = path.join(profile, 'tmp');
  await mkdir(temporary);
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
  // Named as the shell it starts, since a terminal running another program asks before it closes.
  const shell = path.join(profile, 'login', 'sh');
  const launchEnv: Record<string, string> = {
    ...Object.fromEntries(Object.entries(process.env).filter((entry): entry is [string, string] => entry[1] !== undefined)),
    YOKAI_THREADS: path.join(profile, 'threads'),
    ...(settingsMode ? { HOME: profile, USERPROFILE: profile } : {}),
    // The model list follows Claude Code's settings, so the person's own stay out of it.
    CLAUDE_CONFIG_DIR: path.join(profile, 'claude-home'),
    // A test's own programs, when it puts any there.
    PATH: [path.join(profile, 'tools'), path.dirname(process.execPath), process.env.PATH].filter(Boolean).join(path.delimiter),
    TMPDIR: temporary,
    ...executables,
    [claudeCli.executableEnv]: executables[claudeCli.executableEnv] ?? path.join(profile, 'unavailable-claude'),
    [cursorAcp.executableEnv]: executables[cursorAcp.executableEnv] ?? path.join(profile, 'unavailable-cursor'),
    [ollamaConfig.modelEnv]: ollamaPort ? 'fixture-model' : '',
    [ollamaConfig.portEnv]: String(ollamaPort ?? ollamaConfig.defaultPort),
    [lmStudioConfig.modelEnv]: lmStudioPort ? 'fixture-lm-studio' : '',
    [lmStudioConfig.portEnv]: String(lmStudioPort ?? lmStudioConfig.defaultPort),
    // The login shell's PATH comes before a test's own programs, so the person's gh would answer in place of a fake.
    SHELL: shell,
    // Nor is their sign-in found, should a real one run.
    GH_CONFIG_DIR: path.join(profile, 'gh'), GLAB_CONFIG_DIR: path.join(profile, 'glab'),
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
  if (localModels.terminal || localModels.shell) launchEnv.HOME = profile;
  if (localModels.shell) launchEnv.SHELL = localModels.shell;
  // Keeps a real npm off PATH, so install tests only ever reach their fake.
  if (localModels.toolsOnly) launchEnv.PATH = [path.join(profile, 'tools'), '/usr/bin', '/bin'].join(path.delimiter);
  await mkdir(path.dirname(shell), { recursive: true });
  await writeFile(shell, '#!/bin/sh\ncase "$1" in -ilc) exit 1;; esac\nexec /bin/sh "$@"\n', { mode: 0o700 });
  const setup = path.join(profile, 'service-setup.cjs');
  if (localModels.service) await writeFile(setup, localModels.service);
  await prepareProfile?.(profile);
  // Tests close the app while turns run, and must not raise notifications on the machine running them.
  await mkdir(path.join(profile, 'workbench'), { recursive: true });
  await writeFile(path.join(profile, 'workbench', 'preferences.json'),
    JSON.stringify({ version: 1, preferences: { confirmQuit: false, keepAwake: false, notifyDone: 'never', notifyAsk: 'never' } }));
  const launch = () => electron.launch({
    ...(packagedApp && { executablePath: path.join(packagedApp, 'Contents', 'MacOS', 'Yokai') }),
    args: [`--user-data-dir=${profile}`, ...(localModels.service ? ['-r', setup] : []), ...(packagedApp ? [] : ['.'])],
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
      void page.getByRole('button', { name: /^Trust (folders?|server)$/ }).click().catch(() => {});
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
    await ignoreRealPointer(application);
    page.setDefaultTimeout(5000);
    return page;
  }
  const page = await currentPage();
  if (localModels.paneOpen !== false) {
    await page.getByRole('button', { name: 'Expand right sidebar' }).click();
    await page.getByRole('button', { name: 'Collapse right sidebar' }).waitFor();
    // Leaves the window as if nothing had been pressed.
    await page.mouse.move(0, 0);
    // Not only blur: Tab would still go on from the button that was pressed.
    await page.evaluate(() => {
      document.body.tabIndex = -1;
      document.body.focus();
      document.body.removeAttribute('tabindex');
    });
  }
  return { application, page, workspace, profile, async relaunch() {
    await application.close();
    application = await launch();
    agreeToTrust();
    return currentPage();
  }, current: () => application };
}

/**
 * macOS reports where the real pointer is whenever another window opens or closes over this one, which would end the
 * test's own hover or drag. Those events are known by their place on the screen.
 */
async function ignoreRealPointer(application: ElectronApplication) {
  await application.evaluate(({ BrowserWindow, screen }) => {
    for (const window of BrowserWindow.getAllWindows()) {
      window.webContents.on('before-mouse-event', (event, mouse) => {
        if (mouse.type !== 'mouseMove' && mouse.type !== 'mouseLeave') return;
        const [pointer, content] = [screen.getCursorScreenPoint(), window.getContentBounds()];
        if (Math.abs(content.x + mouse.x - pointer.x) <= 1 && Math.abs(content.y + mouse.y - pointer.y) <= 1) event.preventDefault();
      });
    }
  });
}

/** Code that runs `setup` in the service. Electron loads it first, and has the service it starts load it too. */
export function inService<T>(setup: (value: T) => void, value: T) {
  return `if (process.argv[1]?.endsWith('service/entry.js')) {
  delete process.env.NODE_OPTIONS;
  (${setup})(${JSON.stringify(value)});
} else process.env.NODE_OPTIONS = '--require=' + __filename;`;
}

/** Waits until a picture has its bytes, so a broken one does not pass. */
export async function waitForImage(image: Locator) {
  for (let attempt = 0; attempt < 100; attempt++) {
    if (await image.evaluate((element) => (element as HTMLImageElement).naturalWidth > 0)) return;
    await delay(50);
  }
  assert.fail('The picture did not load');
}

/** Opens a provider's settings page through the Providers list. */
export async function openProviderPage(page: Page, provider: string) {
  await page.getByRole('navigation', { name: 'Settings pages' }).getByRole('link', { name: 'Providers' }).click();
  // The sidebar's link closes whichever provider was open.
  await page.getByRole('navigation', { name: 'Settings pages' }).locator('[aria-current="page"]').filter({ hasText: 'Providers' }).waitFor();
  const row = page.getByRole('main').getByRole('button', { name: provider, exact: true });
  await row.click();
  await row.and(page.locator('[aria-expanded="true"]')).waitFor();
}

/** A model's row in the open picker, or every row of its agent. */
export const modelRow = (page: Page, agent: string, model?: string) => page.getByRole('dialog', { name: 'Model', exact: true })
  .getByRole('group', { name: agent, exact: true }).getByRole('option', model ? { name: model, exact: true } : undefined);

/** Sets the effort of the model in use, from the submenu of its picker, and closes the picker. */
export async function chooseEffort(page: Page, level: string) {
  const picker = page.getByRole('dialog', { name: 'Model', exact: true });
  const trigger = page.getByRole('button', { name: 'Model', exact: true });
  await trigger.and(page.locator(':enabled')).click();
  await picker.getByRole('button', { name: 'Effort', exact: true }).click();
  await page.getByRole('menuitemradio', { name: level, exact: true }).click();
  await trigger.getByText(level, { exact: true }).waitFor();
  await page.keyboard.press('Escape');
  await picker.waitFor({ state: 'hidden' });
}

export const sidePane = (page: Page) => page.getByRole('complementary', { name: 'Additional windows' });

/** Opens the Files tab unless the pane already has one. */
export async function openFiles(page: Page) {
  const tab = sidePane(page).getByRole('tab').first();
  const row = sidePane(page).getByRole('button', { name: 'Files', exact: true });
  await tab.or(row).first().waitFor();
  if (await row.isVisible()) await row.click();
  await tab.waitFor();
}

/** Opens Search from the keyboard; the sidebar offers it only while finding a thread. */
export async function openSearch(page: Page) {
  // A key pressed before the window has drawn goes nowhere.
  await page.getByRole('link', { name: 'Home', exact: true }).waitFor();
  await page.keyboard.press('ControlOrMeta+k');
  await page.getByRole('dialog', { name: 'Search', exact: true }).waitFor();
}

export async function openThread(page: Page, title: string, query: string) {
  await openSearch(page);
  const search = page.getByRole('dialog', { name: 'Search' });
  await search.getByRole('combobox').fill(query);
  await search.getByRole('option', { name: title }).click();
}

/** Two saved conversations in one project whose folder holds the files the pane tests read. */
export function filesProfile(projectId: string, sessionId: string, secondId: string) {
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

/** Adds the folder the test's folder dialog answers with as a project, which new threads then start in. */
export async function addProject(page: Page, name = 'Test project') {
  await page.getByRole('button', { name: 'Add project', exact: true }).click();
  const modal = page.getByRole('dialog', { name: 'New project' });
  await modal.getByRole('button', { name: /^Choose folders/ }).click();
  await modal.getByRole('textbox', { name: 'Name', exact: true }).fill(name);
  await modal.getByRole('button', { name: 'Create project' }).click();
  await page.getByRole('heading', { name, level: 1 }).waitFor();
}

export async function togglePlan(page: Page) {
  await page.getByRole('button', { name: 'Add', exact: true }).and(page.locator(':enabled')).click();
  await page.getByRole('menuitemcheckbox', { name: /^Plan mode/ }).click();
}

// Tokens are kept in memory, so no test touches the Keychain. The service loads the module with `import()`,
// which only a module hook sees. The stub marks a file, and the test fails unless it was the one used.
export const memoryKeychain = (marker: string) => inService((marker) => {
  const stub = `import { existsSync, readFileSync, writeFileSync } from 'node:fs';
    const file = ${JSON.stringify(marker)};
    // Kept in the marker file, so it is still there after a restart.
    const kept = new Map(existsSync(file) ? JSON.parse(readFileSync(file, 'utf8') || '[]') : []);
    const save = () => writeFileSync(file, JSON.stringify([...kept]));
    export class AsyncEntry {
      constructor(service, account) { this.key = service + ' ' + account; }
      async getPassword() { return kept.get(this.key) ?? null; }
      async setPassword(value) { kept.set(this.key, value); save(); }
      async deleteCredential() { const had = kept.delete(this.key); save(); return had; }
    }`;
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const { registerHooks } = require('node:module') as { registerHooks(hooks: {
    resolve(specifier: string, context: unknown, next: (specifier: string, context: unknown) => unknown): unknown;
  }): void };
  registerHooks({ resolve: (specifier, context, next) => specifier === '@napi-rs/keyring'
    ? { url: `data:text/javascript,${encodeURIComponent(stub)}`, format: 'module', shortCircuit: true } : next(specifier, context) });
}, marker);

/** A real stdio transport to a local fixture, with no agent install or external account. */
export async function addEcho(page: Page) {
  await page.getByRole('link', { name: 'Tools', exact: true }).first().click();
  await page.getByRole('button', { name: 'Add server' }).click();
  await page.getByRole('radio', { name: 'JSON' }).click();
  await page.getByRole('textbox', { name: 'Paste a server’s configuration' }).fill(JSON.stringify({ mcpServers: { fixture: {
    command: process.execPath, args: [path.resolve('test/fixtures/mcp-echo.mjs')],
  } } }));
  await page.getByRole('button', { name: 'Continue' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Add server' }).click();
  await page.getByRole('switch', { name: 'Enable fixture' }).waitFor();
  await page.getByRole('button', { name: 'Actions for fixture' }).click();
  await page.getByRole('menuitem', { name: 'Test connection' }).click();
  await page.getByText('1 tool', { exact: true }).waitFor();
  await page.getByText('Back to app', { exact: true }).click();
}
