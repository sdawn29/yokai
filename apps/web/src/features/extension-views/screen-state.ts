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
      next.values[block.id] = state.seen[key] === block.value ? state.values[block.id] ?? block.value : block.value;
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
