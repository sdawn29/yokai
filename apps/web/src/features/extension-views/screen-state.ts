import { flatBlocks } from '@yokai/workbench-contract';
import type { ViewBlock } from '@yokai/workbench-contract';

/** What the person typed and ticked, and what the extension last sent for each. */
export type ScreenState = {
  values: Record<string, string | boolean>;
  ticked: Record<string, string[]>;
  seen: Record<string, unknown>;
};

export const emptyScreen = (): ScreenState => ({ values: {}, ticked: {}, seen: {} });

/** New content wins only where the extension changed a value. Gone fields and rows are forgotten. */
export function receive(state: ScreenState, blocks: readonly ViewBlock[]): ScreenState {
  const next = emptyScreen();
  for (const block of flatBlocks(blocks)) {
    if (block.type === 'field') {
      const key = `field ${block.id}`;
      const typed = state.values[block.id];
      // A choice that is no longer offered cannot be sent back.
      const offered = !block.options || block.options.some((option) => option.value === typed);
      next.values[block.id] = state.seen[key] === block.value && offered ? typed ?? block.value : block.value;
      next.seen[key] = block.value;
    } else if (block.type === 'list' && block.selectable) {
      next.ticked[block.id] = block.rows.filter((row) => {
        const key = `row ${block.id} ${row.id}`;
        const selected = row.selected ?? false;
        next.seen[key] = selected;
        return state.seen[key] === selected ? state.ticked[block.id]?.includes(row.id) : selected;
      }).map((row) => row.id);
    }
  }
  return next;
}

export const edit = (state: ScreenState, fieldId: string, value: string | boolean): ScreenState =>
  ({ ...state, values: { ...state.values, [fieldId]: value } });

export function tick(state: ScreenState, listId: string, rowId: string, on: boolean): ScreenState {
  const others = (state.ticked[listId] ?? []).filter((id) => id !== rowId);
  return { ...state, ticked: { ...state.ticked, [listId]: on ? [...others, rowId] : others } };
}

export const payload = ({ values, ticked }: ScreenState) => ({ values, selected: ticked });

export type Held = { key: string; blocks?: readonly ViewBlock[]; state: ScreenState };

/** Input belongs to one screen: another key starts empty, and no content yet keeps what there is. */
export function follow(held: Held, key: string, blocks: readonly ViewBlock[] | undefined): Held {
  const state = held.key === key ? held.state : emptyScreen();
  return { key, blocks, state: blocks ? receive(state, blocks) : state };
}

/** Keys that keep a block mounted when others come and go above it. */
export function blockKeys(blocks: readonly ViewBlock[]) {
  const counts = new Map<string, number>();
  return blocks.map((block) => {
    if ('id' in block) return `id ${block.id}`;
    const count = counts.get(block.type) ?? 0;
    counts.set(block.type, count + 1);
    return `${block.type} ${count}`;
  });
}
