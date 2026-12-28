import type { SDKControlGetContextUsageResponse, SDKRateLimitInfo } from '@anthropic-ai/claude-agent-sdk' with { 'resolution-mode': 'import' };
import { z } from 'zod';
import { agentUsageSchema, contextParts } from '@yokai/workbench-contract';
import type { AgentUsage, ContextPart, PlanLimits } from '@yokai/workbench-contract';

const known = new Set<string>(contextParts);

/** The context window by what fills it. Rows are told apart by kind and ID, never by their English names. */
export function claudeContext({ totalTokens, maxTokens, categories }: Pick<SDKControlGetContextUsageResponse, 'totalTokens' | 'maxTokens' | 'categories'>, cost: number): AgentUsage | undefined {
  const total = agentUsageSchema.safeParse({ used: totalTokens, size: maxTokens, cost: { amount: cost, currency: 'USD' } });
  if (!total.success) return undefined;
  const found = new Map<ContextPart, number>();
  const add = (part: ContextPart, tokens: number) => { if (tokens > 0) found.set(part, (found.get(part) ?? 0) + tokens); };
  let reserved = 0;
  let named = 0;
  for (const { id, kind, tokens } of categories ?? []) {
    if (kind === 'buffer') reserved += tokens;
    if (kind !== 'used') continue;
    named += tokens;
    add(id && known.has(id) ? id as ContextPart : 'other', tokens);
  }
  // The rows are partly estimates. What they leave out of the total is shown as such; rows that pass it are not to be drawn.
  if (named) add('other', totalTokens - named);
  const parts = contextParts.flatMap((part) => { const tokens = found.get(part); return tokens ? [{ part, tokens }] : []; });
  const whole = agentUsageSchema.safeParse({ ...total.data,
    ...(named > 0 && named <= totalTokens && { parts }), ...(reserved > 0 && totalTokens + reserved <= maxTokens && { reserved }) });
  return whole.success ? whole.data : total.data;
}

const percent = (used: number) => Math.min(100, Math.max(0, used));
const window = z.object({ utilization: z.number().nullable(), resets_at: z.string().nullable() }).nullish();
const answer = z.object({ rate_limits_available: z.boolean(), rate_limits: z.object({ five_hour: window, seven_day: window }).nullable() });

function windowOf(found: z.infer<typeof window>) {
  if (!found || found.utilization === null) return undefined;
  const resetsAt = found.resets_at ? Date.parse(found.resets_at) : NaN;
  return { used: percent(found.utilization), ...(resetsAt > 0 && { resetsAt }) };
}

/** Undefined when Claude could not say. An API key has no plan, which clears both windows. */
export function claudeLimits(response: unknown): PlanLimits | undefined {
  const { success, data } = answer.safeParse(response);
  if (!success) return undefined;
  if (!data.rate_limits_available) return { session: undefined, week: undefined };
  return data.rate_limits ? { session: windowOf(data.rate_limits.five_hour), week: windowOf(data.rate_limits.seven_day) } : undefined;
}

/** What a reply says about one window. Its share is a fraction and its time is in seconds, unlike the answer above. */
export function claudeLimitEvent({ status, rateLimitType, utilization, resetsAt }: SDKRateLimitInfo): PlanLimits | undefined {
  const slot = rateLimitType === 'five_hour' ? 'session' : rateLimitType === 'seven_day' ? 'week' : undefined;
  const used = status === 'rejected' ? 100 : utilization === undefined ? undefined : percent(utilization * 100);
  if (!slot || used === undefined) return undefined;
  return { [slot]: { used, ...(resetsAt && { resetsAt: Math.round(resetsAt * 1000) }) } };
}
