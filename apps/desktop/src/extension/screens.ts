/** Main's own copy of what each view shows, so a button means what the person saw. */
import { flatBlocks, viewFields, viewLimits, viewTicks, YokaiError } from '@yokai/workbench-contract';
import type { Confirmation, ViewActionInput, ViewAction, ViewActionRequest, ViewBlock } from '@yokai/workbench-contract';

type Slot = 'view' | 'dialog';
type Stored = { revision: number; text: string; blocks: readonly ViewBlock[] };

const refuse = () => new YokaiError('INVALID_REQUEST', 'This screen has no such item.');

export class Screens {
  private readonly shown = new Map<string, Stored>();
  private revision = 0;

  /** The revision rises only when the content differs, so an unchanged refresh keeps buttons working. */
  store(viewId: string, slot: Slot, blocks: readonly ViewBlock[]) {
    const key = `${viewId} ${slot}`;
    const text = JSON.stringify(blocks);
    const last = this.shown.get(key);
    if (last?.text === text) return last.revision;
    this.shown.set(key, { revision: ++this.revision, text, blocks });
    return this.revision;
  }

  closeDialog(viewId: string) {
    this.shown.delete(`${viewId} dialog`);
  }

  drop(extensionId: string) {
    for (const key of this.shown.keys()) if (key.startsWith(extensionId + '.')) this.shown.delete(key);
  }

  resolve(viewId: string, request: ViewActionRequest): { input: ViewActionInput; confirmation?: Confirmation } {
    const stored = this.shown.get(`${viewId} ${request.dialog ? 'dialog' : 'view'}`);
    if (!stored || stored.revision !== request.revision) throw new YokaiError('BUSY', 'This screen changed. Try again.');
    const all = flatBlocks(stored.blocks);
    const fields = new Map(viewFields(stored.blocks).map((block) => [block.id, block] as const));
    const lists = new Map(all.flatMap((block) => block.type === 'list' ? [[block.id, block] as const] : []));

    const { action: id, row } = request.ref;
    const pressed = row && lists.get(row.list)?.rows.find((item) => item.id === row.id);
    const note = row && !pressed ? lists.get(row.list)?.rows.flatMap((item) => item.notes ?? []).find((item) => item.id === row.id) : undefined;
    const buttons: (Partial<ViewAction> & { id: string })[] = row
      ? [...pressed?.actions ?? [], ...note?.actions ?? [], ...pressed?.open ? [pressed.open] : [],
        ...pressed?.open?.page ? [{ id: pressed.open.page.back }] : []]
      : all.flatMap((block) => block.type === 'actions' || block.type === 'notice' || block.type === 'empty' || block.type === 'text' || block.type === 'footer' ? block.actions ?? []
        : block.type === 'heading' ? [...block.back ? [block.back] : [], ...block.refresh ? [{ id: block.refresh.id }] : []] : []);
    // A link or a jump is the window's own and never the extension's to run.
    const button = buttons.find((item) => item.id === id && !item.link && !item.jump);
    if (!button && (row || !fields.get(id)?.changes)) throw refuse();

    for (const [field, value] of Object.entries(request.values)) {
      const block = fields.get(field);
      if (!block || typeof value !== typeof block.value) throw refuse();
      if (block.options && !block.options.some((option) => option.value === value)) throw refuse();
    }
    for (const [list, rows] of Object.entries(request.selected)) {
      const block = lists.get(list);
      const offered = new Set(block && viewTicks(block).map((item) => item.id));
      if (!block || !(block.selectable || offered.size) || rows.some((chosen) => !offered.has(chosen))) throw refuse();
    }
    if (Buffer.byteLength(JSON.stringify(request.values)) > viewLimits.valueBytes) {
      throw new YokaiError('INVALID_REQUEST', 'This is too much to send at once.');
    }

    const { args, confirm, style } = button ?? {};
    return {
      input: { id, ...(args !== undefined && { args }), values: request.values, selected: request.selected },
      ...(confirm && { confirmation: {
        title: confirm.title, details: confirm.details, confirm: confirm.button, ...(style === 'danger' && { danger: true }),
      } }),
    };
  }
}
