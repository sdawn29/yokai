// Runs the project's checks and prints only what failed. See ../SKILL.md.
import { spawn } from 'node:child_process';
import { Buffer } from 'node:buffer';
import console from 'node:console';
import { existsSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import process from 'node:process';
import { fileURLToPath, URL } from 'node:url';
import { parseArgs, stripVTControlCharacters } from 'node:util';

const root = fileURLToPath(new URL('../../../../', import.meta.url));
const desktop = path.join(root, 'apps/desktop');
const { values } = parseArgs({ options: {
  desktop: { type: 'string' }, name: { type: 'string' }, storybook: { type: 'boolean' }, 'desktop-only': { type: 'boolean' },
} });
const areas = values.desktop?.split(',') ?? [];
const missing = areas.filter((area) => area !== 'all' && !existsSync(path.join(desktop, 'test/desktop', `${area}.test.ts`)));
if (missing.length || ((values.name || values['desktop-only']) && !areas.length)) {
  console.error(missing.length ? `No desktop test file for: ${missing.join(', ')}` : '--name and --desktop-only need --desktop <areas>');
  process.exit(2);
}
const logs = mkdtempSync(path.join(tmpdir(), 'yokai-check-'));
let failed = false;

async function run(name, command, args, cwd = root) {
  const start = Date.now();
  const chunks = [];
  const status = await new Promise((done) => {
    const child = spawn(command, args, { cwd, env: { ...process.env, FORCE_COLOR: '0' }, stdio: ['ignore', 'pipe', 'pipe'] });
    for (const stream of [child.stdout, child.stderr]) stream.on('data', (chunk) => chunks.push(chunk));
    child.on('error', (error) => { chunks.push(Buffer.from(String(error))); done(1); });
    child.on('close', done);
  });
  const output = stripVTControlCharacters(Buffer.concat(chunks).toString());
  const log = path.join(logs, `${name.replaceAll(' ', '-')}.log`);
  writeFileSync(log, output);
  // Every package's test run ends with its own count.
  const count = (word) => [...output.matchAll(new RegExp(`^(?:.*: )?ℹ ${word} (\\d+)$`, 'gm'))].reduce((sum, [, value]) => sum + Number(value), 0);
  const tests = count('tests');
  // A file where no test has the name still counts as one passed test, which would look like a check.
  const empty = status === 0 && Boolean(values.name) && name === 'desktop app tests' && !/^\s*✔ (?!.*\.test\.js \()/m.test(output);
  const ok = status === 0 && !empty;
  console.log(`${ok ? 'pass' : 'FAIL'}  ${name}  ${Math.round((Date.now() - start) / 1000)}s${tests ? `  ${count('pass')} passed, ${count('fail')} failed, ${count('skipped')} skipped` : ''}`);
  if (ok) return true;
  failed = true;
  if (empty) { console.log(`No desktop test matches "${values.name}".`); return false; }
  const from = output.indexOf('failing tests:');
  const lines = (from < 0 ? output : output.slice(from)).trim().split('\n');
  // Bundler warnings bury a compiler error, so show the errors when there are any.
  const errors = lines.filter((line) => /error|✖|\bfailed\b/i.test(line));
  console.log((from >= 0 ? lines.slice(0, 120) : name === 'lint' || !errors.length ? lines.slice(-60) : errors.slice(0, 60)).join('\n'));
  console.log(`Full output: ${log}`);
  return false;
}

const pnpm = (name, ...args) => run(name, 'pnpm', args);
const quick = !values['desktop-only'];
const lint = quick && pnpm('lint', 'lint');
// Typecheck and build write the same folders, so they take turns. The tests run compiled code, so they need a fresh build.
if (quick) await pnpm('typecheck', 'typecheck');
const built = await pnpm('build', 'build');
await lint;
if (built) {
  if (quick) {
    await Promise.all([pnpm('ui tests', '--filter', '@yokai/ui', 'test'), pnpm('web tests', '--filter', '@yokai/web', 'test'), pnpm('site tests', '--filter', '@yokai/site', 'test'),
      pnpm('desktop unit tests', '--filter', '@yokai/desktop', 'test')]);
  }
  // On their own, as they share the screen and their short waits would fail on a busy computer.
  if (areas.length) {
    const files = areas.includes('all') ? ['dist/compiled/test/desktop/*.test.js'] : areas.map((area) => `dist/compiled/test/desktop/${area}.test.js`);
    await run('desktop app tests', process.execPath, ['--test', '--test-concurrency=1', '--test-reporter=spec', ...(values.name ? [`--test-name-pattern=${values.name}`] : []), ...files], desktop);
  }
}
if (values.storybook) await pnpm('storybook tests', 'test:storybook');
process.exitCode = failed ? 1 : 0;
