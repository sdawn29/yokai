import assert from 'node:assert/strict';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { agentToolLimits, nativeLimits } from '../src/config/constants';
import { callYokaiDocs, docsFolder, openDocs, sectionsOf } from '../src/agents/yokai-docs';
import { yokaiContext } from '../src/agents/yokai-context';

const ask = (args: unknown, limit: number = agentToolLimits.toolResultBytes) => callYokaiDocs(args, limit);

test('a question finds the page that answers it', () => {
  const first = (query: string) => /^\[([^\]]+)\]/.exec(ask({ query }).text ?? '')?.[1] ?? '';
  const refs = (query: string) => [...(ask({ query }).text ?? '').matchAll(/^\[([^\]]+)\] /gm)].map(([, ref]) => ref!);
  for (const [question, page] of [
    ['How do I pair my phone?', 'user/devices.md'],
    ['Can an agent read my terminal?', 'user/terminal.md'],
    ['merge a worktree into main', 'user/worktrees.md'],
    ['What is the shortcut to toggle the terminal?', 'user/keybindings.md'],
    ['add an MCP server', 'user/mcp-servers.md'],
    ['Full access', 'user/access-levels.md'],
    ['change the theme accent color', 'user/appearance.md'],
    ['where is my data stored', 'user/data-and-privacy.md'],
    ['run in the background without the desktop app', 'user/cli.md'],
    ['install Claude Code', 'user/providers-claude.md'],
  ] as const) assert.ok(refs(question).some((ref) => ref.startsWith(page)), `${question}: ${refs(question).join(', ')}`);
  assert.match(first('approve a merge request'), /^user\/pull-requests\.md/);
});

test('pages and sections are read by the references a search returns', () => {
  assert.match(ask({}).text!, /- user\/worktrees\.md: Worktrees/);
  assert.match(ask({ page: 'docs/user/worktrees.md' }).text!, /^# Worktrees[^]*## Merge the work/);
  const section = ask({ page: 'user/worktrees.md#merge-the-work' }).text!;
  assert.match(section, /^## Merge the work/);
  assert.doesNotMatch(section, /## Remove or restore/);
  assert.match(ask({ page: 'internals/decisions.md' }, 6_000).text!, /This page is long|Cut short/);
});

test('only documents can be read, and wrong input is refused', () => {
  for (const page of ['../package.json', '/etc/passwd', 'user/../../AGENTS.md', 'user/none.md', 'user/worktrees.md#none']) {
    assert.match(ask({ page }).error ?? '', /no such page/, page);
  }
  for (const args of [{ query: '' }, { query: 'a'.repeat(201) }, { query: 'a', page: 'b' }, { path: 'x' }, 'text', { query: 3 }]) {
    assert.match(ask(args).error ?? '', /Pass query or page/);
  }
  // Search syntax is only text.
  for (const query of ['"', 'body:x OR *', 'NEAR(a b)', '???']) assert.ok(ask({ query }).text);
  assert.match(ask({ query: 'zzxqy' }).text!, /Nothing in the Yokai documentation/);
});

test('a result fits the agent it is for', () => {
  for (const limit of [nativeLimits.toolResultBytes, agentToolLimits.toolResultBytes]) {
    for (const { sections } of openDocs(docsFolder).pages) {
      const { ref, heading } = sections[0]!;
      for (const args of [{ page: ref }, { page: ref.split('#')[0] }, { query: heading.slice(0, 200) }]) {
        const { text } = ask(args, limit);
        assert.ok(text && Buffer.byteLength(text) <= limit, JSON.stringify(args));
      }
    }
  }
});

test('headings in code are text, and repeated ones get their own reference', () => {
  assert.deepEqual(sectionsOf('a.md', '# One\n```bash\n# not a heading\n```\n## Two `x`\n## Two x').map(({ ref }) => ref), ['a.md#one', 'a.md#two-x', 'a.md#two-x-1']);
});

test('a folder without documents is an error', (context) => {
  const folder = mkdtempSync(path.join(tmpdir(), 'yokai-docs-'));
  context.after(() => rmSync(folder, { recursive: true }));
  assert.throws(() => openDocs(folder), /No documents/);
  mkdirSync(path.join(folder, 'user'));
  writeFileSync(path.join(folder, 'user', 'a.md'), '# Alpha\n\nBeta');
  assert.match(openDocs(folder).search('beta', 1_000), /^\[user\/a\.md#alpha\] Alpha/);
});

test('the briefing names the tool only for an agent that has it', () => {
  assert.match(yokaiContext({ agent: 'Codex', visuals: true }), /yokai_docs/);
  assert.doesNotMatch(yokaiContext({ agent: 'Codex', visuals: false }), /yokai_docs/);
});

test('every link in the documents leads somewhere, and the guide lists every page', () => {
  const root = path.dirname(docsFolder);
  const { pages } = openDocs(docsFolder);
  const files = ['README.md', 'AGENTS.md', 'apps/web/README.md', 'packages/ui/README.md', ...pages.map(({ name }) => `docs/${name}`)];
  const broken: string[] = [];
  const linked = new Set<string>();
  for (const file of files) {
    const text = readFileSync(path.join(root, file), 'utf8').replace(/^\s*(`{3,})[^]*?^\s*\1\s*$/gm, '').replace(/`[^`\n]*`/g, '');
    for (const [, link = ''] of text.matchAll(/\]\(([^)\s]+)\)/g)) {
      if (/^[a-z]+:/.test(link)) continue;
      const [target = '', anchor] = link.split('#');
      const full = target ? path.resolve(root, path.dirname(file), target) : path.join(root, file);
      if (file === 'docs/user/README.md') linked.add(path.relative(docsFolder, full));
      // A mock's anchor picks a variation, not a heading.
      if (!existsSync(full) || (anchor && full.endsWith('.md') && !sectionsOf('x', readFileSync(full, 'utf8')).some(({ ref }) => ref === `x#${anchor}`))) broken.push(`${file}: ${link}`);
    }
  }
  assert.deepEqual(broken, []);
  assert.deepEqual(pages.map(({ name }) => name).filter((name) => name.startsWith('user/') && name !== 'user/README.md' && !linked.has(name)), []);
});
