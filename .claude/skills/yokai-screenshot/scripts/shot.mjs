// Takes screenshots of the built desktop app or of a mock. See ../SKILL.md.
import { execFileSync } from 'node:child_process';
import console from 'node:console';
import { randomUUID } from 'node:crypto';
import { existsSync, globSync, statSync } from 'node:fs';
import { mkdir, writeFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import path from 'node:path';
import process from 'node:process';
import { fileURLToPath, pathToFileURL, URL } from 'node:url';
import { parseArgs } from 'node:util';

const root = fileURLToPath(new URL('../../../../', import.meta.url));
const desktop = path.join(root, 'apps/desktop');
const { values, positionals: [target, mock] } = parseArgs({ allowPositionals: true, options: {
  out: { type: 'string' }, steps: { type: 'string' },
  sizes: { type: 'string', default: '1440x900,760x900' }, themes: { type: 'string', default: 'dark' },
} });
const usage = 'Usage: shot.mjs app|mock [mock name] --out <folder> [--steps file.mjs] [--sizes 1440x900,760x900] [--themes dark,light]';
const sizes = values.sizes.split(',').map((size) => size.split('x').map(Number));
const themes = values.themes.split(',');
if (!values.out || !['app', 'mock'].includes(target) || (target === 'mock' && !mock)
  || sizes.some((size) => size.length !== 2 || size.some((side) => !(side > 0))) || themes.some((theme) => !['dark', 'light'].includes(theme))) {
  console.error(usage);
  process.exit(2);
}
const out = path.resolve(values.out);
const steps = values.steps && (await import(pathToFileURL(path.resolve(values.steps)).href)).default;
const require = createRequire(path.join(desktop, 'package.json'));
await mkdir(out, { recursive: true });

/** Waits for finite animations to end, so a menu is not caught half open. */
const settle = (page) => page.evaluate(async () => {
  const { document, requestAnimationFrame, setTimeout } = globalThis;
  await new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done)));
  const finite = document.getAnimations().filter((animation) => Number.isFinite(animation.effect?.getComputedTiming().endTime));
  await Promise.race([Promise.allSettled(finite.map((animation) => animation.finished)), new Promise((done) => setTimeout(done, 1500))]);
});

async function capture(page, theme, resize, run) {
  page.on('pageerror', (error) => console.error(`page error: ${error.message}`));
  const shot = async (name) => {
    for (const [width, height] of sizes) {
      const actual = await resize(width, height) ?? height;
      if (actual !== height) console.error(`Warning: this screen only fits ${actual} px of height, not ${height}.`);
      await settle(page);
      const file = path.join(out, `${name}-${theme}-${width}x${actual}.png`);
      await page.screenshot({ path: file, scale: 'css' });
      console.log(file);
    }
  };
  try {
    await run(shot);
  } catch (error) {
    const file = path.join(out, `failed-${theme}.png`);
    await page.screenshot({ path: file, scale: 'css' }).catch(() => {});
    console.error(`A step failed; the window then is in ${file}\n${error.stack}`);
    process.exitCode = 1;
  }
}

/** A project with uncommitted changes and three finished threads. */
async function seed(profile) {
  const folder = path.join(profile, 'storefront');
  const git = (...args) => execFileSync('git', ['-C', folder, '-c', 'user.name=Yokai', '-c', 'user.email=yokai@example.invalid', '-c', 'commit.gpgsign=false', ...args], { stdio: 'ignore' });
  await mkdir(path.join(folder, 'src'), { recursive: true });
  await writeFile(path.join(folder, 'README.md'), '# Storefront\n\nThe shop and its checkout.\n');
  await writeFile(path.join(folder, 'src/total.ts'), 'export function total(prices: number[]) {\n  return prices.reduce((sum, price) => sum + price, 0);\n}\n');
  git('init', '-b', 'main');
  git('add', '.');
  git('commit', '-m', 'Add the total');
  await writeFile(path.join(folder, 'src/total.ts'), 'export function total(prices: number[], discount = 0) {\n  const sum = prices.reduce((all, price) => all + price, 0);\n  return Math.max(0, sum - discount);\n}\n');
  await writeFile(path.join(folder, 'src/discount.ts'), "export const codes = { WELCOME: 10 };\n");
  const projectId = randomUUID();
  const reply = 'Codes are read from the cart, then taken off the total.\n\n## What changed\n\n- `total` takes a discount and never goes below zero.\n- The codes have a file of their own.\n\n| Code | Amount |\n| --- | --- |\n| WELCOME | 10 |\n\n```ts\ntotal([20, 5], codes.WELCOME); // 15\n```';
  const threads = [['Add discount codes', 'Add discount codes to checkout', reply], ['Explain the checkout', 'How does checkout work?', 'It adds up the prices in the cart.'],
    ['A much longer thread title that has to be cut short somewhere in the sidebar', 'Find the slow query', 'No query is slow.']];
  const workbench = path.join(profile, 'workbench');
  await mkdir(workbench, { recursive: true });
  await writeFile(path.join(workbench, 'projects.json'), JSON.stringify({ version: 2, projects: [{ id: projectId, name: 'Storefront', folders: [{ id: randomUUID(), root: folder }] }] }));
  await writeFile(path.join(workbench, 'threads.json'), JSON.stringify({ version: 2, sessions: threads.map(([title, prompt, response]) => (
    { id: randomUUID(), title, provider: 'mock', projectId, turns: [{ id: randomUUID(), prompt, response, status: 'completed' }] })) }));
}

async function shootApp() {
  const built = path.join(desktop, 'dist/compiled/test/desktop/workbench.js');
  if (!existsSync(built)) throw new Error('The app is not built. Run pnpm build first.');
  const newest = Math.max(...globSync(['apps/*/src/**/*.{ts,tsx,css}', 'packages/*/src/**/*.{ts,tsx,css}', 'apps/desktop/test/desktop/workbench.ts'], { cwd: root })
    .map((file) => statSync(path.join(root, file)).mtimeMs));
  if (newest > statSync(built).mtimeMs) console.error('Warning: the source is newer than the build, so these may show old UI. Run pnpm build.');
  process.chdir(desktop); // The launcher finds the app and its fixtures from here.
  const helpers = require(built);
  for (const theme of themes) {
    const cleanups = [];
    try {
      const app = await helpers.launchWorkbench({ after: (cleanup) => cleanups.push(cleanup) }, false, false, { prepareProfile: seed });
      let { page } = app;
      if (theme !== 'dark') {
        // The launcher writes the preferences itself, so the theme goes in between two launches.
        await writeFile(path.join(app.profile, 'workbench/preferences.json'), JSON.stringify({ version: 1,
          preferences: { theme, confirmQuit: false, keepAwake: false, notifyDone: 'never', notifyAsk: 'never' } }));
        page = await app.relaunch();
      }
      await page.waitForFunction((theme) => globalThis.document.documentElement.dataset.theme === theme, theme);
      // A build that stopped halfway has no working preload, and the window then shows built-in sample data.
      await page.getByRole('link', { name: /Explain the checkout/ }).waitFor()
        .catch(() => { throw new Error('The app opened without the sample project. The last build may have failed: run pnpm build and read its errors.'); });
      const resize = async (width, height) => {
        await app.current().evaluate(({ BrowserWindow }, size) => BrowserWindow.getAllWindows()[0].setContentSize(...size), [width, height]);
        await page.waitForFunction((width) => globalThis.innerWidth === width, width)
          .catch(() => { throw new Error(`The window cannot be ${width} px wide here. It is at least 720 px and at most the screen.`); });
        return page.evaluate(() => globalThis.innerHeight);
      };
      await capture(page, theme, resize, (shot) => steps ? steps({ page, shot, app, helpers }) : (async () => {
        await page.getByRole('link', { name: 'Home', exact: true }).waitFor();
        await shot('home');
        await page.getByRole('link', { name: /^Add discount codes/ }).click();
        await page.getByRole('heading', { name: 'What changed' }).waitFor();
        await shot('thread');
      })());
    } finally {
      for (const cleanup of cleanups) await cleanup();
    }
  }
}

async function shootMock() {
  const file = path.join(root, 'docs/mocks', `${mock}.html`);
  if (!existsSync(file)) throw new Error(`No ${file}. Build it with: node packages/ui/mocks/build.mjs ${mock}`);
  const browser = await require('playwright-core').chromium.launch({ channel: 'chrome' });
  try {
    for (const theme of themes) {
      const page = await browser.newPage();
      page.setDefaultTimeout(5000);
      await page.goto(pathToFileURL(file).href);
      await page.locator('#root > *').first().waitFor();
      const paint = () => page.evaluate((theme) => { globalThis.document.documentElement.dataset.theme = theme; }, theme);
      await capture(page, theme, async (width, height) => { await page.setViewportSize({ width, height }); await paint(); },
        (shot) => steps ? steps({ page, shot }) : shot(mock));
      await page.close();
    }
  } finally {
    await browser.close();
  }
}

await (target === 'app' ? shootApp() : shootMock());
