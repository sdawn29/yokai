export type Status = 'needs' | 'failed' | 'working' | 'review' | 'done';
export interface Thread {
  id: string; title: string; project: string; branch: string; status: Status; note: string;
  added: number; removed: number; agent: string; updated: string; used: number;
}
const row = (id: string, title: string, project: string, branch: string, status: Status, note: string, added: number, removed: number, agent: string, updated: string, used = 20): Thread =>
  ({ id, title, project, branch, status, note, added, removed, agent, updated, used });

export const threads: Thread[] = [
  row('codes', 'Add discount codes', 'Storefront', 'feat/discount-codes', 'needs', 'Run a database migration', 86, 12, 'Claude Code', '1 min', 38),
  row('tax', 'Round tax per line, not per order', 'Billing API', 'fix/tax-rounding', 'needs', 'Which rounding rule', 14, 9, 'Codex', '6 min', 22),
  row('flaky', 'Make the checkout tests reliable', 'Storefront', 'test/checkout-waits', 'failed', 'Agent stopped responding', 31, 27, 'Claude Code', '18 min', 71),
  row('stripe', 'Move the whole checkout, with saved cards and wallets, to Stripe Elements without breaking existing orders', 'Storefront', 'feat/stripe-elements-for-returning-customers', 'working', 'Editing payment-form.tsx', 412, 208, 'Claude Code', 'Now', 54),
  row('export', 'Export invoices as CSV', 'Billing API', 'feat/invoice-csv', 'working', 'Running tests', 120, 4, 'Codex', 'Now', 31),
  row('search', 'Search notes by tag', 'Field notes', 'feat/tag-search', 'review', 'Checks passed', 64, 18, 'Cursor', '42 min', 44),
  row('images', 'Load product images lazily', 'Storefront', 'perf/lazy-images', 'review', 'Checks passed', 22, 6, 'Claude Code', '1 h', 19),
  row('explain', 'Explain the checkout', 'Storefront', 'main', 'done', '', 0, 0, 'Claude Code', '2 h'),
  row('deps', 'Update dependencies', 'Billing API', 'main', 'done', '', 0, 0, 'Codex', '3 h'),
  row('sync', 'Fix sync after sleep', 'Field notes', 'main', 'done', '', 0, 0, 'Cursor', '5 h'),
  row('empty', 'Show an empty cart page', 'Storefront', 'main', 'done', '', 0, 0, 'Claude Code', '1 d'),
  row('logs', 'Remove card numbers from logs', 'Billing API', 'main', 'done', '', 0, 0, 'Claude Code', '1 d'),
  row('fonts', 'Bundle the fonts', 'Field notes', 'main', 'done', '', 0, 0, 'Codex', '2 d'),
  row('webhook', 'Retry failed webhooks', 'Billing API', 'main', 'done', '', 0, 0, 'Claude Code', '3 d'),
];
export const projects = ['Storefront', 'Billing API', 'Field notes'];

export interface Change { path: string; added: number; removed: number; lines: [kind: ' ' | '+' | '-', text: string][] }
export const changes: Change[] = [
  { path: 'src/checkout/total.ts', added: 6, removed: 2, lines: [
    [' ', "import type { Cart } from './cart';"], ['+', "import { findCode } from './codes';"], [' ', ''],
    ['-', 'export function total(cart: Cart) {'], ['-', '  return cart.lines.reduce((sum, line) => sum + line.price, 0);'],
    ['+', 'export function total(cart: Cart, code?: string) {'], ['+', '  const sum = cart.lines.reduce((sum, line) => sum + line.price, 0);'],
    ['+', '  const discount = code ? findCode(code)?.amount ?? 0 : 0;'], ['+', '  // A code never takes the total below zero.'], ['+', '  return Math.max(0, sum - discount);'], [' ', '}'] ] },
  { path: 'src/checkout/codes.ts', added: 5, removed: 0, lines: [
    ['+', "import { db } from '../db';"], ['+', ''], ['+', 'export function findCode(code: string) {'], ['+', '  return db.codes.get(code.trim().toUpperCase());'], ['+', '}'] ] },
  { path: 'src/checkout/checkout-form.tsx', added: 4, removed: 1, lines: [
    [' ', '<form onSubmit={submit}>'], ['-', '  <Summary total={total(cart)} />'], ['+', '  <TextField label="Discount code" value={code}'], ['+', '    onChange={(event) => setCode(event.target.value)}'], ['+', '    error={codeError} />'], ['+', '  <Summary total={total(cart, code)} />'], [' ', '</form>'] ] },
  { path: 'db/migrations/0014_discount_codes.sql', added: 5, removed: 0, lines: [
    ['+', 'CREATE TABLE discount_codes ('], ['+', '  code TEXT PRIMARY KEY,'], ['+', '  amount INTEGER NOT NULL,'], ['+', '  expires_at TIMESTAMP'], ['+', ');'] ] },
];
export const lineCount = (of: 'added' | 'removed') => changes.reduce((sum, change) => sum + change[of], 0);
threads[0]!.added = lineCount('added');
threads[0]!.removed = lineCount('removed');

export interface Step { kind: 'read' | 'edit' | 'run' | 'search'; verb: string; target: string; result: string; time: string; output?: string; change?: string }
export const steps: Step[] = [
  { kind: 'search', verb: 'Search', target: 'total(', result: '7 matches', time: '0.2 s', output: 'src/checkout/total.ts:3\nsrc/checkout/checkout-form.tsx:41\nsrc/orders/receipt.ts:18\n4 more in test/' },
  { kind: 'read', verb: 'Read', target: 'src/checkout/total.ts', result: '5 lines', time: '0.1 s', output: 'export function total(cart: Cart) {\n  return cart.lines.reduce((sum, line) => sum + line.price, 0);\n}' },
  { kind: 'edit', verb: 'Edit', target: 'src/checkout/total.ts', result: '', time: '0.3 s', change: 'src/checkout/total.ts' },
  { kind: 'edit', verb: 'Create', target: 'src/checkout/codes.ts', result: '', time: '0.2 s', change: 'src/checkout/codes.ts' },
  { kind: 'edit', verb: 'Edit', target: 'src/checkout/checkout-form.tsx', result: '', time: '0.3 s', change: 'src/checkout/checkout-form.tsx' },
  { kind: 'edit', verb: 'Create', target: 'db/migrations/0014_discount_codes.sql', result: '', time: '0.2 s', change: 'db/migrations/0014_discount_codes.sql' },
  { kind: 'run', verb: 'Run', target: 'pnpm test checkout', result: '42 passed', time: '8.4 s', output: '✓ test/total.test.ts (18)\n✓ test/codes.test.ts (9)\n✓ test/checkout-form.test.tsx (15)\n\nTests  42 passed (42)\nTime   8.4 s' },
];

export const servers = [
  { name: 'Linear', address: 'https://mcp.linear.app/mcp', tools: 23, state: 'on', words: 'Ready' },
  { name: 'Postgres', address: 'npx @acme/postgres-mcp', tools: 6, state: 'on', words: 'Ready' },
  { name: 'Sentry', address: 'https://mcp.sentry.dev/mcp', tools: 0, state: 'attention', words: 'Sign in' },
  { name: 'Figma', address: 'http://127.0.0.1:3845/mcp', tools: 0, state: 'failed', words: 'Offline' },
] as const;
