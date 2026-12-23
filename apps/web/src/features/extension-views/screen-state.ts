import { flatBlocks, viewFields, viewTicks } from '@yokai/workbench-contract';
import type { ViewActionRef, ViewBlock } from '@yokai/workbench-contract';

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
  for (const field of viewFields(blocks)) {
    const key = `field ${field.id}`;
    const typed = state.values[field.id];
    // A choice that is no longer offered cannot be sent back.
    const offered = !field.options || field.options.some((option) => option.value === typed);
    next.values[field.id] = state.seen[key] === field.value && offered ? typed ?? field.value : field.value;
    next.seen[key] = field.value;
  }
  for (const block of flatBlocks(blocks)) {
    if (block.type !== 'list') continue;
    const ticks = viewTicks(block);
    if (!block.selectable && !ticks.length) continue;
    next.ticked[block.id] = ticks.filter(({ id, selected }) => {
      const key = `row ${block.id} ${id}`;
      next.seen[key] = selected;
      return state.seen[key] === selected ? state.ticked[block.id]?.includes(id) : selected;
    }).map(({ id }) => id);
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
export function blockKeys(blocks: readonly { type: string; id?: string }[]) {
  const counts = new Map<string, number>();
  return blocks.map((block) => {
    if (block.id !== undefined) return `id ${block.id}`;
    const count = counts.get(block.type) ?? 0;
    counts.set(block.type, count + 1);
    return `${block.type} ${count}`;
  });
}

/** A skeleton in the shape of what has not arrived. Only the window draws it. */
export type Bones = { type: 'bones'; shape: 'page' | 'text' | 'list' | 'comments' };

export type Pending = {
  blocks: readonly (ViewBlock | Bones)[];
  /** The row that is filling in. */
  row?: ViewActionRef['row'];
  /** The list is shown as it was, with its refresh button turning. */
  spinning?: boolean;
  /** How Back leaves a page that has not arrived. */
  leave?: ViewActionRef;
};

/** What to draw from the press until the new screen arrives. Nothing means the old screen and a plain wait. */
export function pendingScreen(shown: readonly ViewBlock[], ref: ViewActionRef, values: ScreenState['values'],
  behind?: readonly ViewBlock[]): Pending | undefined {
  const all = flatBlocks(shown);
  if (ref.row) {
    const list = all.flatMap((block) => block.type === 'list' && block.id === ref.row!.list ? [block] : [])[0];
    const row = list?.rows.find((item) => item.id === ref.row!.id);
    const page = row?.open?.page;
    if (page && ref.action === page.back) return { blocks: shown, spinning: true };
    if (!row?.open || ref.action !== row.open.id) return;
    if (page) {
      return {
        blocks: [{ type: 'heading', title: page.title, back: { id: page.back }, ...(page.link && { link: page.link }) },
          { type: 'text', text: row.title, strong: true }, { type: 'bones', shape: 'page' }],
        leave: { action: page.back, row: ref.row },
      };
    }
    if (!row.lines) return;
    // An open file closes at once; a closed one fills in under its own row.
    if (row.diff === undefined) return { blocks: shown, row: ref.row };
    return { blocks: shown.map((block) => block === list
      ? { ...list, rows: list.rows.map((item) => item === row ? { ...item, diff: undefined } : item) } : block) };
  }
  const tabs = shown.findIndex((block) => block.type === 'field' && block.id === ref.action && block.kind === 'tabs' && block.changes);
  const field = shown[tabs];
  if (field?.type === 'field') {
    const shape = field.options?.find((option) => option.value === values[field.id])?.bones;
    return shape && { blocks: [...shown.slice(0, tabs + 1), { type: 'bones', shape }] };
  }
  if (all.some((block) => block.type === 'heading' && block.back?.id === ref.action)) return behind && { blocks: behind, spinning: true };
  if (all.some((block) => (block.type === 'heading' && block.refresh?.id === ref.action)
    || ('actions' in block && block.actions?.some((item) => item.id === ref.action && item.icon === 'refresh')))) {
    return { blocks: shown, spinning: true };
  }
  return undefined;
}
