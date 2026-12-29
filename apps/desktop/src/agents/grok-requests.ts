import { z } from 'zod';
import { agentLimits, agentProviderNames } from '@yokai/workbench-contract';
import type { TurnContext } from './adapter';
import { questionsFromChoices } from './agent-questions';

const name = agentProviderNames.grok;

export const askRequest = z.object({
  sessionId: z.string(),
  questions: z.array(z.object({
    question: z.string(), multiSelect: z.boolean().nullish(),
    options: z.array(z.object({ label: z.string(), description: z.string().optional() })),
  })),
});

export const planRequest = z.object({ sessionId: z.string(), planContent: z.string().nullish() });

/** `x.ai/ask_user_question`: answers are keyed by the question's own text. */
export async function answerQuestions({ questions }: z.infer<typeof askRequest>, turn: TurnContext, signal: AbortSignal) {
  const shown = questionsFromChoices(questions);
  if (!shown || !turn.requestAnswers) {
    turn.emitNotice?.(`${name} asked questions Yokai can’t show in full, so Yokai skipped them.`, 'Questions skipped');
    return { outcome: 'skip_interview' };
  }
  const answers = await turn.requestAnswers(shown, undefined, signal);
  if (answers === 'skipped') return { outcome: 'skip_interview' };
  if (typeof answers === 'string') return { outcome: 'cancelled' };
  return { outcome: 'accepted', answers: Object.fromEntries(questions.map(({ question }, index) => {
    const { picks, text } = answers[index]!;
    return [question, [...picks, ...(text?.trim() ? [text.trim()] : [])]];
  })) };
}

/** `x.ai/exit_plan_mode`: anything but `approved` keeps Grok Build planning. */
export async function reviewPlan({ planContent }: z.infer<typeof planRequest>, turn: TurnContext, signal: AbortSignal) {
  const plan = planContent?.trim() ? planContent : `${name} did not send the plan text.`;
  if (plan.length > agentLimits.agentApprovalDetails) {
    turn.emitNotice?.(`${name} asked to start on a plan of ${Math.ceil(plan.length / 1024)} KB. ` +
      `Yokai can show up to ${agentLimits.agentApprovalDetails / 1024} KB, so it kept ${name} planning.`);
    return { outcome: 'cancelled' };
  }
  const choice = await turn.requestApproval(`${name} wants to start on this plan`, plan, signal, 'plan');
  // Its answer has no room for words, so they follow as a message.
  if (typeof choice === 'object') turn.followUp?.(choice.note);
  return { outcome: choice === 'approved' ? 'approved' : 'cancelled' };
}
