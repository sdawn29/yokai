import type { ReactNode } from 'react';
import { CircleXIcon, DiffIcon, PullRequestIcon, QuestionIcon } from '../../src';

export interface Project {
  id: string; name: string; branch?: string; changes: number;
  folders: { name: string; parent: string }[];
  waiting: Waiting[];
}
/** Something the project left open. It either writes a message or opens the thread it is about. */
export interface Waiting { id: string; kind: 'thread' | 'server' | 'pull' | 'changes'; title: string; fact?: ReactNode; prompt?: string }

export const waitingIcons = {
  thread: <QuestionIcon size={16} className="text-caution" />, server: <CircleXIcon size={16} className="text-danger" />,
  pull: <PullRequestIcon size={16} />, changes: <DiffIcon size={16} />,
};
const lines = (added: number, removed: number) => <span className="flex gap-1 tabular-nums"><span className="text-positive">+{added}</span><span className="text-danger">−{removed}</span></span>;

const storefront: Project = {
  id: 'storefront', name: 'Storefront', branch: 'feat/discount-codes', changes: 3, folders: [{ name: 'storefront', parent: 'Developer' }],
  waiting: [
    { id: 'w1', kind: 'thread', title: 'Move checkout to Stripe Elements', fact: 'Needs you' },
    { id: 'w2', kind: 'server', title: 'Fix the dev server', fact: 'Stopped', prompt: 'The dev server stopped with an error. Find out why and fix it.' },
    { id: 'w3', kind: 'pull', title: 'Fix the checks on #42', fact: '2 failed', prompt: 'Two checks failed on pull request #42, Add discount codes. Find out why and fix them.' },
    { id: 'w4', kind: 'changes', title: 'Review 3 changed files', fact: lines(48, 12), prompt: 'Review my uncommitted changes. Look for bugs and missing tests before I commit.' },
  ],
};
const bare = (id: string, name: string, changes: number): Project => ({ id, name, branch: 'main', changes, folders: [{ name: id, parent: 'Developer' }],
  waiting: changes ? [{ id: `${id}-c`, kind: 'changes', title: `Review ${changes} changed ${changes === 1 ? 'file' : 'files'}`, fact: lines(9, 2), prompt: 'Review my uncommitted changes. Look for bugs and missing tests before I commit.' }] : [] });
export const projects = [storefront, bare('field-notes', 'Field notes', 1), bare('billing-api', 'Billing API', 0)];

const wordy = 'Move the whole checkout, with saved cards, wallets and the old invoice flow, to Stripe Elements without breaking existing orders';
export const longProject: Project = {
  ...storefront, id: 'long', name: 'Storefront and customer accounts platform monorepo', branch: 'feat/discount-codes-for-returning-customers-and-gift-cards', changes: 128,
  waiting: storefront.waiting.map((item, index) => index ? item : { ...item, title: wordy }),
};

/** Up in the empty box brings these back. */
export const earlier = ['Explain how the checkout calculates tax', 'Find tests that fail now and then, and make them reliable'];

const effort = { current: 'high', options: ['low', 'medium', 'high'].map((id) => ({ id, name: id[0]!.toUpperCase() + id.slice(1) })) };
const model = (provider: string, modelId: string, label: string) => ({ value: `${provider}:${modelId}`, modelId, label, previewConfiguration: { effort } });
export const agents = [
  { provider: 'claude', items: [model('claude', 'opus', 'Opus'), model('claude', 'sonnet', 'Sonnet')] },
  { provider: 'codex', items: [model('codex', 'codex', 'Codex')] },
];
