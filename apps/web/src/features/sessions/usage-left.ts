import type { AgentPlanLimits, AgentProvider, AgentUsage, ContextPart, PlanLimits } from '@yokai/workbench-contract';

export const partNames: Record<ContextPart, string> = {
  messages: 'Messages', system_tools: 'System tools', mcp_tools: 'MCP tools', system_prompt: 'System prompt', memory_files: 'Memory files',
  skills: 'Skills', other: 'Other', cached_input: 'Cached input', new_input: 'New input', output: 'Output',
};

/** A share as it is shown. Only what is really used up reads as 100%. */
export const shownPercent = (percent: number) => percent >= 100 ? 100 : Math.min(99, Math.round(percent));
export const contextPercent = ({ used, size }: AgentUsage) => shownPercent(used / size * 100);

/** Amber from 80% in use and red from 95%. Below that a share has no tone of its own. */
export function usageTone(percent: number) {
  if (percent >= 95) return { text: 'text-danger', fill: 'bg-danger', dot: 'danger' } as const;
  if (percent >= 80) return { text: 'text-caution', fill: 'bg-caution', dot: 'caution' } as const;
  return undefined;
}

export interface LimitReading { id: keyof PlanLimits; name: string; percent: number; resetsAt?: number }

/** The windows an agent has a reading for. One that has reset since says nothing until the next. */
export function limitReadings(limits: AgentPlanLimits | undefined, provider: AgentProvider, now: number): LimitReading[] {
  const found = provider === 'claude' || provider === 'codex' ? limits?.[provider] : undefined;
  return ([['session', '5-hour limit'], ['week', 'Weekly limit']] as const).flatMap(([id, name]) => {
    const reading = found?.[id];
    return reading && !(reading.resetsAt && reading.resetsAt <= now)
      ? [{ id, name, percent: shownPercent(reading.used), resetsAt: reading.resetsAt }] : [];
  });
}

/** The time today, the weekday and time within a week, else the date and time. */
export function resetTime(at: number, now: number, locale?: string) {
  const date = new Date(at);
  const today = new Date(now);
  const time = new Intl.DateTimeFormat(locale, { hour: 'numeric', minute: '2-digit' }).format(date);
  if (date.toDateString() === today.toDateString()) return { time };
  // The same weekday a week on would read as today.
  const near = at - now < 7 * 86_400_000 && date.getDay() !== today.getDay();
  return { time, day: new Intl.DateTimeFormat(locale, near ? { weekday: 'short' } : { day: 'numeric', month: 'short' }).format(date) };
}

/** `Resets 17:30`, or `Resets Tue 12:30`. */
export function resetLabel(at: number, now: number, locale?: string) {
  const { day, time } = resetTime(at, now, locale);
  return `Resets ${day ? `${day} ` : ''}${time}`;
}

/** What the status line says of a window, from 80%. */
export function limitWarning({ name, percent, resetsAt }: LimitReading, agent: string, now: number, locale?: string) {
  if (percent < 80) return undefined;
  const { day, time } = resetsAt ? resetTime(resetsAt, now, locale) : {};
  const limit = `${agent}’s ${name.toLowerCase()}`;
  return { reached: percent >= 100, text: `${percent >= 100 ? `You have reached ${limit}` : `${percent}% of ${limit} is used`}.`
    + (time ? ` It resets ${day ? `on ${day} ` : ''}at ${time}.` : '') };
}
