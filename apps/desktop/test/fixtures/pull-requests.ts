import assert from 'node:assert/strict';
import { defaultPreferences, flatBlocks } from '@yokai/workbench-contract';
import type { Preferences, ViewActionRef, ViewBlock } from '@yokai/workbench-contract';
import type { Reviews } from '../../src/agents/review-run';
import { createPullRequests } from '../../src/git-providers/pane';
import type { PullRequests } from '../../src/git-providers/pane';

const signal = () => new AbortController().signal;
const noAgents: Reviews = { list: async () => [], close: async () => {}, review: async () => assert.fail('Unexpected review'), write: async () => assert.fail('Unexpected text') };

/** The tab over a folder, driven as the window drives it. */
export function openPane<Fixture extends { folder: string }>(fixture: Fixture, { agents = noAgents, changed = () => {}, trusts = true, preferences = {} }: { agents?: Reviews; changed?: () => void; trusts?: boolean; preferences?: Partial<Preferences> } = {}) {
  const asked: { confirmed: string[]; trusted: string[] } = { confirmed: [], trusted: [] };
  const requests = createPullRequests({ agents, changed, preferences: () => ({ ...defaultPreferences, ...preferences }),
    trusted: async (_folder, action) => { asked.trusted.push(action.type); return trusts; },
    confirm: async (question) => { asked.confirmed.push(question.title); return true; } });
  let revision = 0;
  /** One look, as the window takes it. */
  const look = async (folder: string | undefined = fixture.folder) => {
    const content = await requests.view(folder || undefined, signal());
    revision = content.revision;
    return content.blocks;
  };
  /** Looks until nothing is on its way. */
  const read = async (folder: string | undefined = fixture.folder) => {
    for (let attempt = 0; attempt < 1200; attempt++) {
      const blocks = await look(folder);
      if (!waiting(blocks)) return blocks;
      await new Promise((resolve) => setTimeout(resolve, 25));
    }
    throw new Error(`Never settled: ${text(await look(folder))}`);
  };
  let last: Awaited<ReturnType<PullRequests['action']>> = {};
  const press = async (ref: ViewActionRef, values: Record<string, string> = {}, folder: string | undefined = fixture.folder,
    selected: Record<string, string[]> = {}) => {
    last = await requests.action(folder || undefined, { ref, dialog: false, revision, values, selected }, signal());
    return read(folder);
  };
  /** Presses without waiting for what follows. */
  const tap = async (ref: ViewActionRef, values: Record<string, string> = {}) => {
    last = await requests.action(fixture.folder, { ref, dialog: false, revision, values, selected: {} }, signal());
    return look();
  };
  /** Presses in the dialog the last press opened. */
  const answer = async (id: string, values: Record<string, string>) => {
    last = await requests.action(fixture.folder, { ref: { action: id }, dialog: true, revision: last.dialog!.revision, values, selected: {} }, signal());
    return read();
  };
  const refresh = () => press({ action: 'refresh' });
  const failed = (folder?: string) => requests.failed(folder, signal());
  return { ...fixture, failed, look, read, press, tap, answer, refresh, asked, result: () => last };
}

export const waiting = (blocks: ViewBlock[]) => flatBlocks(blocks).some((block) => (block.type === 'loading' && block.bones) || (block.type === 'heading' && block.refresh?.busy)
  || (block.type === 'thread' && block.comments.some((comment) => comment.sending)) || (block.type === 'footer' && /^(?:Sending to|Merging into) /.test(block.text ?? '')));
export const threads = (blocks: ViewBlock[]) => flatBlocks(blocks).flatMap((block) => block.type === 'thread' ? [block] : []);
export const tab = (value: string) => [{ action: 'tab' }, { tab: value }] as const;
export const rows = (blocks: ViewBlock[], id: string) => flatBlocks(blocks).flatMap((block) => block.type === 'list' && block.id === id ? block.rows : []);
export const text = (blocks: ViewBlock[]) => JSON.stringify(blocks);
export const openRow = (list: string, id: string) => ({ action: 'open', row: { list, id } });
export const actions = (blocks: ViewBlock[]) => flatBlocks(blocks).flatMap((block) => block.type === 'actions' || block.type === 'footer' || block.type === 'notice' ? block.actions ?? [] : []);
