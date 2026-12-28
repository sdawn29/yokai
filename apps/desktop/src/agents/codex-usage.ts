import { z } from 'zod';
import { agentUsageSchema } from '@yokai/workbench-contract';
import type { AgentUsage, PlanLimits } from '@yokai/workbench-contract';

const total = z.object({ last: z.object({ totalTokens: z.number() }), modelContextWindow: z.number() });
const counts = z.object({ last: z.object({ inputTokens: z.number(), cachedInputTokens: z.number(), outputTokens: z.number() }) });

/** Codex says how its last request was counted, not what is in its context. */
export function codexContext(tokenUsage: unknown): AgentUsage | undefined {
  const reading = total.safeParse(tokenUsage).data;
  if (!reading) return undefined;
  const base = { used: reading.last.totalTokens, size: reading.modelContextWindow };
  const last = counts.safeParse(tokenUsage).data?.last;
  const parts = last && [
    { part: 'cached_input', tokens: last.cachedInputTokens },
    { part: 'new_input', tokens: last.inputTokens - last.cachedInputTokens },
    { part: 'output', tokens: last.outputTokens },
  ].filter(({ tokens }) => tokens !== 0);
  if (parts?.length && parts.reduce((sum, { tokens }) => sum + tokens, 0) === base.used) {
    const whole = agentUsageSchema.safeParse({ ...base, parts });
    if (whole.success) return whole.data;
  }
  return agentUsageSchema.safeParse(base).data;
}

const slot = z.object({ usedPercent: z.number(), windowDurationMins: z.number().nullish(), resetsAt: z.number().nullish() }).nullish();
const report = z.object({ rateLimits: z.object({ limitId: z.string().nullish(), primary: slot, secondary: slot }) });
/** The two windows Yokai shows, by their length in minutes. */
const windows = { 300: 'session', 10_080: 'week' } as const;

/** Reads an account's limits, and the updates after them, which leave out what did not change. */
export function codexLimits() {
  const held: Partial<Record<'primary' | 'secondary', NonNullable<z.infer<typeof slot>>>> = {};
  return (data: unknown, complete = false): PlanLimits | undefined => {
    const limits = report.safeParse(data).data?.rateLimits;
    // A model can have an allowance of its own beside the plan's.
    if (!limits || (limits.limitId && limits.limitId !== 'codex')) return undefined;
    if (complete) { delete held.primary; delete held.secondary; }
    const found: PlanLimits = complete ? { session: undefined, week: undefined } : {};
    for (const name of ['primary', 'secondary'] as const) {
      const next = limits[name];
      if (next) held[name] = { usedPercent: next.usedPercent, windowDurationMins: next.windowDurationMins ?? held[name]?.windowDurationMins,
        resetsAt: next.resetsAt ?? held[name]?.resetsAt };
      const { usedPercent, windowDurationMins, resetsAt } = held[name] ?? {};
      const kind = windows[windowDurationMins as keyof typeof windows];
      if (!kind || usedPercent === undefined) continue;
      found[kind] = { used: Math.min(100, Math.max(0, usedPercent)), ...(resetsAt && { resetsAt: Math.round(resetsAt * 1000) }) };
    }
    return found;
  };
}
