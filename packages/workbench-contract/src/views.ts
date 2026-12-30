/** What the service puts in the Pull requests tab. The window draws it with its own components. */
import { z } from 'zod';
import { json, message, title } from './basics';

export const viewLimits = {
  blocks: 100, rows: 200, actions: 8, facts: 12, notes: 100, comments: 50, diffBytes: 61_440, contentBytes: 98_304, valueBytes: 65_536,
} as const;

const id = z.string().regex(/^[a-z0-9][a-z0-9._-]{0,63}$/i);
const states = z.enum(['on', 'off', 'running', 'attention', 'failed']);
/** Longer than a label: a row or a header may be named by someone else's title. */
const longTitle = z.string().trim().min(1).max(256);
/** Opened in the person's browser. The service is not told. */
const link = z.string().max(2048).refine((value) => {
  const url = URL.parse(value);
  return !!url && url.protocol === 'https:' && !url.username && !url.password;
}, 'Expected an https link without credentials');
/** The window's own glyphs, by what they stand for. */
const icon = z.enum(['branch', 'checks', 'user', 'folder', 'refresh', 'edit', 'comment', 'clock', 'diff', 'merge']);
const press = z.strictObject({ id, args: json.optional() });
/** A row that leads to another page says what that page is called and how to leave it, so both work while it loads. */
const open = press.extend({ page: z.strictObject({ title: longTitle, back: id, link: link.optional() }).optional() });
const utf8 = new TextEncoder();
const diffText = z.string().refine((text) => utf8.encode(text).length <= viewLimits.diffBytes, 'Diff is too large');
const confirmation = z.strictObject({ title, details: z.array(z.string().max(1024)).max(8), button: title });
const action = z.strictObject({
  id, label: title, args: json.optional(), style: z.enum(['primary', 'secondary', 'danger']).optional(),
  confirm: confirmation.optional(), link: link.optional(),
  /** Draws the button as its icon alone; the label is its name and tooltip. */
  icon: icon.optional(),
  /** Keeps the label beside the icon. */
  labelled: z.boolean().optional(),
  /** Shown but not pressable. The words beside it say why. */
  disabled: z.boolean().optional(),
  /** Scrolls to the block with this id. The service is not called. */
  jump: id.optional(),
}).refine((item) => !item.link || !item.jump, 'A button opens a link or jumps, not both');
const actions = z.array(action).max(viewLimits.actions)
  .refine((list) => new Set(list.map((item) => item.id)).size === list.length, 'Action ids must be unique in a group');
/** A few words with an icon, or with a state's own shape. */
const facts = z.array(z.strictObject({ text: longTitle, icon: icon.optional(), state: states.optional() })).max(viewLimits.facts);
const note = z.strictObject({
  id, title: longTitle, facts: facts.optional(), text: message.optional(),
  /** Drawn only while the row's own diff is closed. */
  diff: diffText.optional(),
  /** Present when the note can be ticked. Ticks are sent with the list's rows. */
  selected: z.boolean().optional(),
  actions: actions.optional(),
  /** A text area in place of the text. */
  field: z.strictObject({ id, label: title, value: z.string().max(viewLimits.valueBytes) }).optional(),
});
const row = z.strictObject({
  id, title: longTitle, meta: z.string().max(512).optional(), icon: icon.optional(),
  status: z.strictObject({ text: title, state: states }).optional(),
  actions: actions.optional(), selected: z.boolean().optional(),
  /** What pressing the row does. */
  open: open.optional(),
  lines: z.strictObject({ added: z.int().nonnegative(), removed: z.int().nonnegative() }).optional(),
  /** Read under the row, for what does not fit beside the title. */
  text: message.optional(),
  /** Drawn under the row, for the one the person opened. */
  diff: diffText.optional(),
  /** Rows of one group stand together under its name. */
  group: title.optional(),
  facts: facts.optional(),
  /** What is said about the row, drawn under it. */
  notes: z.array(note).max(viewLimits.notes).optional(),
}).refine((item) => !item.open || (item.open.page?.back !== item.open.id
  && !item.actions?.some((other) => other.id === item.open?.id || other.id === item.open?.page?.back)), 'Action ids must be unique in a row');

const leaves = [
  z.strictObject({
    type: z.literal('text'), text: message, strong: z.boolean().optional(), copy: z.boolean().optional(),
    markdown: z.boolean().optional(), icon: icon.optional(), actions: actions.optional(),
    /** The small heading of a group, or a line that steps back. */
    label: z.boolean().optional(), quiet: z.boolean().optional(),
    /** Where a button's `jump` lands. */
    id: id.optional(),
  }),
  z.strictObject({
    type: z.literal('heading'), title: longTitle, description: z.string().max(512).optional(),
    back: press.optional(), link: link.optional(), icon: icon.optional(),
    /** Draws a refresh button, and how old what is shown is. `at` is in milliseconds since 1970. */
    refresh: z.strictObject({ id, at: z.int().nonnegative().optional(), busy: z.boolean().optional() }).optional(),
  }),
  z.strictObject({ type: z.literal('facts'), items: facts }),
  z.strictObject({ type: z.literal('branches'), source: z.string().min(1).max(256), target: z.string().min(1).max(256) }),
  z.strictObject({
    type: z.literal('comment'), author: title, time: title, file: z.string().max(1024).optional(), text: message,
    markdown: z.boolean().optional(),
  }),
  z.strictObject({
    type: z.literal('thread'), file: z.string().min(1).max(1024).optional(), line: z.int().positive().optional(),
    /** Left out when there is nothing to resolve. A resolved thread starts closed. */
    resolved: z.boolean().optional(),
    /** The code it is about, or that it was made on code since changed. */
    diff: diffText.optional(), outdated: z.boolean().optional(),
    comments: z.array(z.strictObject({
      author: title, time: title, text: message, markdown: z.boolean().optional(), sending: z.boolean().optional(),
    })).min(1).max(viewLimits.comments),
  }),
  z.strictObject({ type: z.literal('status'), text: title, state: states }),
  z.strictObject({ type: z.literal('notice'), tone: z.enum(['info', 'caution', 'danger']), title, text: message, actions: actions.optional() }),
  z.strictObject({ type: z.literal('loading'), text: title,
    /** Draws a skeleton in this shape; the text is its name. */
    bones: z.enum(['text', 'list', 'comments']).optional() }),
  z.strictObject({ type: z.literal('empty'), title, description: z.string().max(512).optional(), actions: actions.optional() }),
  z.strictObject({
    type: z.literal('list'), id, label: title, selectable: z.boolean().optional(), searchable: z.boolean().optional(),
    /** Offers a tree of the rows, whose `meta` is their folder. */
    tree: z.enum(['open', 'closed']).optional(),
    rows: z.array(row).max(viewLimits.rows).refine((rows) => {
      const ids = rows.flatMap((item) => [item.id, ...(item.notes ?? []).map((other) => other.id)]);
      return new Set(ids).size === ids.length;
    }, 'Row and note ids must be unique'),
  }),
  z.strictObject({
    type: z.literal('field'), id, label: title, kind: z.enum(['text', 'textarea', 'select', 'switch', 'segments', 'tabs']),
    value: z.union([z.string().max(viewLimits.valueBytes), z.boolean()]),
    options: z.array(z.strictObject({ value: z.string().max(256), label: title, suffix: z.string().max(8).optional(),
      /** The shape of what a tab brings, drawn while it loads. */
      bones: z.enum(['text', 'list', 'comments']).optional(),
    })).max(64).optional(),
    changes: z.boolean().optional(),
    /** What a switch does, under its label. */
    description: z.string().max(512).optional(),
  }),
  z.strictObject({
    type: z.literal('diff'), file: z.string().min(1).max(1024), line: z.int().positive().optional(),
    text: diffText,
  }),
  z.strictObject({ type: z.literal('actions'), actions }),
] as const;
const leaf = z.discriminatedUnion('type', leaves);
const space = z.literal([0, 4, 8, 12, 16, 24, 32]).optional();
/** A row or column around `inner`. Each call is one more level of nesting. */
const around = <Inner extends z.ZodType>(inner: Inner) => z.strictObject({
  type: z.enum(['row', 'column']), blocks: z.array(inner).max(viewLimits.blocks), gap: space, padding: space, margin: space,
});
const nested = z.discriminatedUnion('type', [...leaves, around(z.discriminatedUnion('type', [...leaves, around(leaf)]))]);
const container = around(nested);
const inColumn = z.discriminatedUnion('type', [...leaves, container]);
const block = z.discriminatedUnion('type', [
  ...leaves,
  container,
  /** Held at the foot of a pane or dialog. */
  z.strictObject({ type: z.literal('footer'), text: title.optional(), actions }),
  z.strictObject({ type: z.literal('columns'), main: z.array(inColumn).max(viewLimits.blocks), side: z.array(inColumn).max(viewLimits.blocks) }),
]);
export type ViewBlock = z.infer<typeof block>;
export type ViewAction = z.infer<typeof action>;
export type ViewState = z.infer<typeof states>;
export type ViewFact = z.infer<typeof facts>[number];
export type ViewNote = z.infer<typeof note>;
export type ViewRow = z.infer<typeof row>;

/** Every block, each followed by the blocks it holds. */
export function flatBlocks(blocks: readonly ViewBlock[]): ViewBlock[] {
  return blocks.flatMap((item) => {
    if (item.type === 'columns') return [item, ...flatBlocks(item.main), ...flatBlocks(item.side)];
    return item.type === 'row' || item.type === 'column' ? [item, ...flatBlocks(item.blocks)] : [item];
  });
}

/** The fields of a screen, with those inside a note. */
export function viewFields(blocks: readonly ViewBlock[]) {
  return flatBlocks(blocks).flatMap((item) => item.type === 'field' ? [item]
    : item.type === 'list' ? item.rows.flatMap((entry) => (entry.notes ?? []).flatMap(({ field }) => field
      ? [{ type: 'field' as const, kind: 'textarea' as const, options: undefined, changes: undefined, ...field }] : [])) : []);
}

/** What can be ticked in a list: its rows, when they can be, and its notes that can be. */
export function viewTicks(list: Extract<ViewBlock, { type: 'list' }>) {
  return list.rows.flatMap((entry) => [...(list.selectable ? [{ id: entry.id, selected: entry.selected ?? false }] : []),
    ...(entry.notes ?? []).flatMap(({ id, selected }) => selected === undefined ? [] : [{ id, selected }])]);
}

const blocks = z.array(block).max(viewLimits.blocks).superRefine((list, context) => {
  const all = flatBlocks(list);
  const refuse = (problem: string) => context.addIssue({ code: 'custom', message: problem });
  if (all.length > viewLimits.blocks) refuse('Too many blocks');
  const seen = new Set<string>();
  const buttons = all.flatMap((item): { id: string }[] => {
    if (item.type === 'actions' || item.type === 'notice' || item.type === 'empty' || item.type === 'text' || item.type === 'footer') return item.actions ?? [];
    if (item.type === 'field') return item.changes ? [item] : [];
    return item.type === 'heading' ? [...(item.back ? [item.back] : []), ...(item.refresh ? [item.refresh] : [])] : [];
  });
  if (list.some((item, index) => item.type === 'footer' && index !== list.length - 1)) refuse('A footer is the last block');
  if (new Set(buttons.map((item) => item.id)).size !== buttons.length) refuse('Action ids must be unique in a view');
  const fields = viewFields(list);
  for (const { id } of [...fields, ...all.flatMap((item) => item.type === 'list' || (item.type === 'text' && item.id) ? [{ id: item.id! }] : [])]) {
    if (seen.has(id)) refuse('List and field ids must be unique');
    seen.add(id);
  }
  for (const item of fields) {
    const choice = item.kind === 'select' || item.kind === 'segments' || item.kind === 'tabs';
    if (typeof item.value !== (item.kind === 'switch' ? 'boolean' : 'string')) refuse('A field value does not fit its kind');
    if (choice && !item.options?.some((option) => option.value === item.value)) refuse('A choice needs options that include its value');
    if (!choice && (item.changes || item.options)) refuse('Only a choice has options or reports changes');
  }
});

export const viewContent = z.strictObject({ blocks });
export type ViewContent = z.infer<typeof viewContent>;

const values = z.record(id, z.union([z.string().max(viewLimits.valueBytes), z.boolean()]));
const selected = z.record(id, z.array(id).max(viewLimits.rows * 2));

/** What an action is told. `args` comes from the service's own copy of the screen. */
export const viewActionInput = z.strictObject({ id, args: json.optional(), values, selected });
export type ViewActionInput = z.infer<typeof viewActionInput>;
/** Which button or field on screen the person used. */
export const viewActionRef = z.strictObject({ action: id, row: z.strictObject({ list: id, id }).optional() });
export type ViewActionRef = z.infer<typeof viewActionRef>;
export const viewActionRequest = z.strictObject({
  ref: viewActionRef, dialog: z.boolean(), revision: z.int().nonnegative(), values, selected,
});
export type ViewActionRequest = z.infer<typeof viewActionRequest>;

export const viewActionResult = z.strictObject({
  message: message.optional(),
  dialog: z.strictObject({ title, blocks }).optional(),
  close: z.literal(true).optional(),
  draft: z.string().min(1).max(20_000).optional(),
});
export type ViewActionResult = z.infer<typeof viewActionResult>;

const revision = z.int().nonnegative();
/** Content as the window gets it. The revision goes back with an action. */
export const viewShown = viewContent.extend({ revision });
export const viewOutcome = viewActionResult.extend({ dialog: z.strictObject({ title, blocks, revision }).optional() });
export type ViewOutcome = z.infer<typeof viewOutcome>;
