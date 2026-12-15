import type { CanUseTool, OnElicitation, PermissionResult } from '@anthropic-ai/claude-agent-sdk' with { 'resolution-mode': 'import' };
import { agentLimits, agentProviderNames, agentQuestionsSchema, questionLimits } from '@yokai/workbench-contract';
import { z } from 'zod';
import type { TurnContext } from './adapter';
import { formContent, questionsFromForm } from './agent-questions';
import { readableJson } from './approval-details';

const name = agentProviderNames.claude;
const deny = (message: string): PermissionResult => ({ behavior: 'deny', message });
const declined = 'The person declined this request.';

const askInput = z.object({ questions: z.array(z.object({
  question: z.string(), header: z.string().optional(), multiSelect: z.boolean().optional(),
  options: z.array(z.object({ label: z.string(), description: z.string().optional() })),
})) });

/** Claude's own questions as Yokai's, or nothing when they cannot be shown in full. */
function questions(input: unknown) {
  const asked = askInput.safeParse(input).data?.questions;
  if (!asked) return;
  const shown = agentQuestionsSchema.safeParse(asked.map((item, index) => ({
    key: `question_${index}`, title: item.header?.slice(0, questionLimits.title) || undefined, prompt: item.question,
    ...(item.multiSelect && { multiple: true }),
    options: item.options.map(({ label, description }) => ({ value: label, label, description: description || undefined })),
    otherKey: `question_${index}_custom`,
  }))).data;
  // Two choices with one label could not be told apart in the card or in the answer.
  if (!shown || shown.some(({ options }) => new Set(options?.map(({ value }) => value)).size !== options?.length)) return;
  return { shown, asked };
}

/** Puts what Claude asks for in front of the person, one card at a time. */
export function claudePermissions(turn: () => TurnContext | undefined) {
  let queue: Promise<unknown> = Promise.resolve();
  function inTurn<T>(requested: AbortSignal, none: T, ask: (context: TurnContext, signal: AbortSignal) => Promise<T>) {
    const context = turn();
    const answer = queue.then(async () => {
      if (!context || context !== turn()) return none;
      const signal = AbortSignal.any([context.signal, requested]);
      if (signal.aborted) return none;
      try {
        const answered = await ask(context, signal);
        return signal.aborted ? none : answered;
      } catch {
        return none;
      }
    });
    queue = answer;
    return answer;
  }

  const canUseTool: CanUseTool = (tool, input, options) => inTurn(options.signal, deny(declined), async (context, signal) => {
    if (tool === 'AskUserQuestion') {
      const form = questions(input);
      if (!form || !context.requestAnswers) {
        context.emitNotice?.(`${name} asked questions Yokai can’t show in full, so Yokai declined them.`, 'Questions declined');
        return deny('These questions could not be shown to the person.');
      }
      const answers = await context.requestAnswers(form.shown, undefined, signal);
      if (typeof answers === 'string') return deny('The person did not answer.');
      return { behavior: 'allow', updatedInput: { ...input, answers: Object.fromEntries(form.asked.map((item, index) => {
        const { picks, text } = answers[index]!;
        return [item.question, [...picks, ...(text?.trim() ? [text.trim()] : [])].join(', ')];
      })) } };
    }
    const plan = tool === 'ExitPlanMode' && typeof input.plan === 'string' && input.plan.trim() ? input.plan : undefined;
    const details = plan ?? readableJson({ tool, input, blockedPath: options.blockedPath });
    const description = options.title?.trim() || `${name} wants to use ${tool}`;
    if (details.length > agentLimits.agentApprovalDetails) {
      context.emitNotice?.(`${name} asked for “${description.slice(0, 200)}” (${Math.ceil(details.length / 1024)} KB). ` +
        `Yokai can show up to ${agentLimits.agentApprovalDetails / 1024} KB, so it denied the request. Nothing was run.`);
      return deny('The request was too large to show to the person.');
    }
    const label = options.agentID ? `Subagent · ${description}` : description;
    const choice = await context.requestApproval(label.slice(0, 256), details, signal, plan ? 'plan' : undefined);
    return choice === 'approved' ? { behavior: 'allow', updatedInput: input } : deny(declined);
  });

  const onElicitation: OnElicitation = (request, options) => inTurn(options.signal, { action: 'cancel' as const }, async (context, signal) => {
    const form = request.mode === 'url' ? undefined : questionsFromForm(request);
    if (!form || !context.requestAnswers) {
      context.emitNotice?.(`${name} passed on a form with more than choices and text fields, or too much to show in full, ` +
        'so Yokai declined it.', 'Form declined: Yokai can’t show it');
      return { action: 'decline' as const };
    }
    const answers = await context.requestAnswers(form.questions, form.intro, signal);
    if (answers === 'cancelled') return { action: 'cancel' as const };
    return answers === 'skipped' ? { action: 'decline' as const }
      : { action: 'accept' as const, content: formContent(form.questions, answers) };
  });

  return { canUseTool, onElicitation };
}
