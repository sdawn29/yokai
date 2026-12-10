import type { PickerItem } from '@yokai/ui';

const effortNames: Readonly<Record<string, string>> = {
  none: 'None', minimal: 'Minimal', low: 'Low', medium: 'Medium', high: 'High',
  xhigh: 'Extra High', 'extra-high': 'Extra High', max: 'Max', ultra: 'Ultra',
};

const effortSuffix = /[\s·-]+(extra[\s-]+high|xhigh|minimal|none|low|medium|high|max|ultra)$/i;
const contextSuffix = /[\s·-]+(?:context[\s-]+)?(\d{2,}k|\d+(?:\.\d+)?m)(?:[\s-]+context(?:[\s-]+window)?)?$/i;
const variantSuffix = /[\s·-]+(no[\s-]+thinking|thinking|fast)$/i;
const trailingNotice = /\s*\(no zdr\)$/i;

function splitSuffixes(value: string) {
  let base = value;
  const qualifier = /\s+\(([-\w.\s,]+)\)$/.exec(base);
  if (qualifier?.[1] && (effortSuffix.test(' ' + qualifier[1]) || contextSuffix.test(' ' + qualifier[1]))) {
    base = base.slice(0, qualifier.index) + ' ' + qualifier[1].replace(/,\s*/g, ' ');
  }
  const modifiers: string[] = [];
  let effort: string | undefined;
  let context: string | undefined;
  const bracket = /\[([^\]]+)\]$/.exec(base);
  if (bracket?.[1]) {
    const parameters = bracket[1].split(',');
    if (parameters.every((parameter) => /^(?:(?:effort|reasoning|reasoning_effort|thinking|fast|context)=)?[\w.-]+$/.test(parameter))) {
      for (const parameter of parameters) {
        const [key, option] = parameter.toLowerCase().split('=');
        if (option && key && ['effort', 'reasoning', 'reasoning_effort'].includes(key)) effort = effortNames[option];
        if ((key === 'fast' && option === 'true') || key === 'thinking' && option) modifiers.push(key + ':' + option);
        if (key === 'context' || !option) {
          const length = option ?? key;
          if (length && /^(?:\d{2,}k|\d+(?:\.\d+)?m)$/.test(length)) context = length.toUpperCase();
        }
      }
      if (effort || context) base = base.slice(0, bracket.index);
    }
  }

  while (base) {
    const effortMatch = effortSuffix.exec(base);
    const contextMatch = contextSuffix.exec(base);
    const match = effortMatch ?? contextMatch ?? variantSuffix.exec(base);
    if (!match?.[1]) break;
    if (effortMatch) effort ??= effortNames[match[1].toLowerCase().replace(/\s+/g, '-')];
    if (contextMatch) context ??= match[1].toUpperCase();
    if (!effortMatch && !contextMatch) {
      const modifier = match[1].toLowerCase().replace(/[\s-]+/g, '-');
      modifiers.push(modifier === 'no-thinking' ? 'thinking:false' : modifier + ':true');
    }
    base = base.slice(0, match.index);
  }
  return { base, effort, context, modifiers: [...new Set(modifiers)].sort().join(',') };
}

export interface CursorVariant extends PickerItem {
  effort?: string;
  context?: string;
  modifiers: string;
}

export function groupCursorVariants(items: readonly (PickerItem & { modelId?: string })[]) {
  const byModel = new Map<string, { members: CursorVariant[]; label: string }>();
  const familyIds = new Map<string, string>();
  for (const item of items) {
    if (!item.modelId) continue;
    const id = splitSuffixes(item.modelId);
    const notice = trailingNotice.exec(item.label)?.[0];
    const label = splitSuffixes(item.label.replace(trailingNotice, ''));
    const effort = id.effort ?? label.effort;
    const context = id.context ?? label.context;
    const familyId = id.base || item.modelId;
    if (!label.base) continue;
    const family = byModel.get(familyId) ?? { members: [], label: label.base + (notice ?? '') };
    family.members.push({ ...item, effort, context, modifiers: id.modifiers || label.modifiers });
    byModel.set(familyId, family);
    familyIds.set(item.value, familyId);
  }

  const families = new Map<string, { item: PickerItem; variants: readonly CursorVariant[] }>();
  const displayed = items.flatMap<PickerItem>((item) => {
    const id = familyIds.get(item.value);
    const family = id && byModel.get(id);
    if (!id || !family || !family.members.some(({ effort, context }) => effort || context)) return [item];
    const value = `cursor-family:${id}`;
    if (families.has(value)) return [];
    const group = {
      value, label: family.label,
      keywords: family.members.flatMap((member) => [member.label, ...(member.keywords ?? [])]),
    };
    families.set(value, { item: group, variants: family.members });
    return [group];
  });
  return { displayed, families };
}
