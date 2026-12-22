/** What an extension may put on screen. The window draws it with its own components. */
import { z } from 'zod';
import { contributionId, json, message, title } from './basics';

export const viewLimits = {
  blocks: 40, rows: 200, actions: 8, diffBytes: 61_440, contentBytes: 98_304, valueBytes: 65_536,
} as const;

const id = z.string().regex(/^[a-z0-9][a-z0-9._-]{0,63}$/i);
const states = z.enum(['on', 'off', 'running', 'attention', 'failed']);
const confirmation = z.strictObject({ title, details: z.array(z.string().max(1024)).max(8), button: title });
const action = z.strictObject({
  id, label: title, args: json.optional(), style: z.enum(['primary', 'secondary', 'danger']).optional(),
  confirm: confirmation.optional(),
});
const actions = z.array(action).max(viewLimits.actions)
  .refine((list) => new Set(list.map((item) => item.id)).size === list.length, 'Action ids must be unique in a group');
const row = z.strictObject({
  id, title, meta: z.string().max(512).optional(),
  status: z.strictObject({ text: title, state: states }).optional(),
  actions: actions.optional(), selected: z.boolean().optional(),
});
const utf8 = new TextEncoder();

const leaves = [
  z.strictObject({ type: z.literal('text'), text: message }),
  z.strictObject({ type: z.literal('heading'), title, description: z.string().max(512).optional() }),
  z.strictObject({ type: z.literal('status'), text: title, state: states }),
  z.strictObject({ type: z.literal('notice'), tone: z.enum(['info', 'caution', 'danger']), title, text: message, actions: actions.optional() }),
  z.strictObject({ type: z.literal('loading'), text: title }),
  z.strictObject({ type: z.literal('empty'), title, description: z.string().max(512).optional(), actions: actions.optional() }),
  z.strictObject({
    type: z.literal('list'), id, label: title, selectable: z.boolean().optional(), searchable: z.boolean().optional(),
    rows: z.array(row).max(viewLimits.rows).refine((rows) => new Set(rows.map((item) => item.id)).size === rows.length, 'Row ids must be unique'),
  }),
  z.strictObject({
    type: z.literal('field'), id, label: title, kind: z.enum(['text', 'textarea', 'select', 'switch', 'segments']),
    value: z.union([z.string().max(viewLimits.valueBytes), z.boolean()]),
    options: z.array(z.strictObject({ value: z.string().max(256), label: title })).max(64).optional(),
    changes: z.boolean().optional(),
  }),
  z.strictObject({
    type: z.literal('diff'), file: z.string().min(1).max(1024), line: z.int().positive().optional(),
    text: z.string().refine((text) => utf8.encode(text).length <= viewLimits.diffBytes, 'Diff is too large'),
  }),
  z.strictObject({ type: z.literal('actions'), actions }),
  z.strictObject({ type: z.literal('command'), commandId: contributionId, label: title }),
] as const;
const leaf = z.discriminatedUnion('type', leaves);
const block = z.discriminatedUnion('type', [
  ...leaves,
  z.strictObject({ type: z.literal('columns'), main: z.array(leaf).max(viewLimits.blocks), side: z.array(leaf).max(viewLimits.blocks) }),
]);
export type ViewBlock = z.infer<typeof block>;
export type ViewAction = z.infer<typeof action>;

/** Every block, with the two sides of columns after it. */
export function flatBlocks(blocks: readonly ViewBlock[]): ViewBlock[] {
  return blocks.flatMap((item) => item.type === 'columns' ? [item, ...item.main, ...item.side] : [item]);
}

const blocks = z.array(block).max(viewLimits.blocks).superRefine((list, context) => {
  const all = flatBlocks(list);
  const refuse = (problem: string) => context.addIssue({ code: 'custom', message: problem });
  if (all.length > viewLimits.blocks) refuse('Too many blocks');
  const seen = new Set<string>();
  const buttons = all.flatMap((item) => item.type === 'actions' || item.type === 'notice' || item.type === 'empty'
    ? item.actions ?? [] : item.type === 'field' && item.changes ? [item] : []);
  if (new Set(buttons.map((item) => item.id)).size !== buttons.length) refuse('Action ids must be unique in a view');
  for (const item of all) {
    if (item.type !== 'list' && item.type !== 'field') continue;
    if (seen.has(item.id)) refuse('List and field ids must be unique');
    seen.add(item.id);
    if (item.type !== 'field') continue;
    const choice = item.kind === 'select' || item.kind === 'segments';
    if (typeof item.value !== (item.kind === 'switch' ? 'boolean' : 'string')) refuse('A field value does not fit its kind');
    if (choice && !item.options?.some((option) => option.value === item.value)) refuse('A choice needs options that include its value');
    if (!choice && (item.changes || item.options)) refuse('Only a choice has options or reports changes');
  }
});

export const viewContent = z.strictObject({ blocks });
export type ViewContent = z.infer<typeof viewContent>;

const values = z.record(id, z.union([z.string().max(viewLimits.valueBytes), z.boolean()]));
const selected = z.record(id, z.array(id).max(viewLimits.rows));

/** What the extension is told. `args` comes from main's own copy of the screen. */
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
  open: contributionId.optional(),
});
export type ViewActionResult = z.infer<typeof viewActionResult>;

const revision = z.int().nonnegative();
/** Content as the window gets it. The revision goes back with an action. */
export const viewShown = viewContent.extend({ revision });
export type ViewShown = z.infer<typeof viewShown>;
export const viewOutcome = viewActionResult.extend({ dialog: z.strictObject({ title, blocks, revision }).optional() });
export type ViewOutcome = z.infer<typeof viewOutcome>;
