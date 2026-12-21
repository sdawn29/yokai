import type { AgentWorkStep } from './agents';

type Tool = Extract<AgentWorkStep, { kind: 'tool' }>;
export type WorkStepGroup = { message: string } | { run: AgentWorkStep[]; start: number };

const plural = (value: number, noun: string) => `${value} ${noun}${value === 1 ? '' : 's'}`;
export const isWorkTool = (step: AgentWorkStep): step is Tool => step.kind === 'tool';
/** A call still running, or a thought still streaming. */
export const isCurrentStep = (step: AgentWorkStep) => (isWorkTool(step) && step.status === 'running') || (step.kind === 'thought' && step.live === true);

/** What a finished run of calls and thoughts did, in a line. */
export function summarizeWorkSteps(steps: AgentWorkStep[]): string {
  const tools = steps.filter(isWorkTool);
  const of = (tool: Tool['tool']) => tools.filter((step) => step.tool === tool).length;
  const others = tools.length - of('read') - of('edit') - of('execute') - of('search');
  const text = [
    of('search') && (of('search') === 1 ? 'searched once' : `searched ${of('search')} times`),
    of('read') && `read ${plural(of('read'), 'file')}`, of('edit') && `edited ${plural(of('edit'), 'file')}`,
    of('execute') && `ran ${plural(of('execute'), 'command')}`, others && `used ${plural(others, 'tool')}`,
    !tools.length && 'thought',
  ].filter(Boolean).join(', ');
  return text.charAt(0).toUpperCase() + text.slice(1);
}

/** Consecutive calls and thoughts form one run; anything the subagent said ends it. `start` is the run's first step. */
export function groupWorkSteps(steps: AgentWorkStep[]): WorkStepGroup[] {
  const groups: WorkStepGroup[] = [];
  steps.forEach((step, index) => {
    if (step.kind === 'message') {
      groups.push({ message: step.text });
      return;
    }
    const last = groups.at(-1);
    if (last && 'run' in last) last.run.push(step);
    else groups.push({ run: [step], start: index });
  });
  return groups;
}
