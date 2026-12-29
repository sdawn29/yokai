import path from 'node:path';
import { z } from 'zod';
import { agentActivityLimits, agentLimits, agentProviderNames } from '@yokai/workbench-contract';
import type { AgentPlanStep } from '@yokai/workbench-contract';
import type { ClientApp, Stream } from '@agentclientprotocol/sdk' with { "resolution-mode": "import" };
import type { TurnContext } from './adapter';
import { questionsFromChoices } from './agent-questions';
import { cursorSubagent } from './cursor-work';

const name = agentProviderNames.cursor;

/*
 * Cursor's own ACP methods. Cursor holds the turn open until each one is answered. Methods not listed here are
 * answered with "method not found" by the ACP library.
 */

const askRequest = z.object({
  title: z.string().nullish(),
  questions: z.array(z.object({
    id: z.string(), prompt: z.string(), allowMultiple: z.boolean().nullish(),
    options: z.array(z.object({ id: z.string(), label: z.string() })),
  })).min(1),
});
const planRequest = z.object({ overview: z.string().nullish(), plan: z.string().nullish() });
const todosRequest = z.object({
  todos: z.array(z.object({ id: z.string(), content: z.string().nullish(), status: z.string().nullish() })).max(256),
  merge: z.boolean().nullish(),
});
const taskRequest = z.object({ agentId: z.string().nullish(), durationMs: z.number().nullish() });
const imageRequest = z.object({ filePath: z.string().nullish() });

const cancelled = { outcome: { outcome: 'cancelled' } } as const;
const skipped = (reason: string) => ({ outcome: { outcome: 'skipped', reason } }) as const;

async function answerQuestions({ title, questions }: z.infer<typeof askRequest>, turn: TurnContext, signal: AbortSignal) {
  const shown = questionsFromChoices(questions.map(({ prompt, allowMultiple, options }) =>
    ({ question: prompt, header: title ?? undefined, multiSelect: allowMultiple, options })));
  if (!shown || !turn.requestAnswers) {
    turn.emitNotice?.(`${name} asked questions Yokai can’t show in full, so Yokai skipped them.`, 'Questions skipped');
    return skipped('The client could not display these questions.');
  }
  const answers = await turn.requestAnswers(shown, undefined, signal);
  if (answers === 'skipped') return skipped('The user skipped these questions.');
  if (typeof answers === 'string') return cancelled;
  // Cursor takes option IDs only, so typed words go back as the reason for not picking.
  if (answers.some(({ text }) => text?.trim())) {
    const said = questions.map(({ prompt }, index) => {
      const { picks, text } = answers[index]!;
      return `${prompt}: ${[...picks, ...(text?.trim() ? [text.trim()] : [])].join(', ')}`;
    });
    return skipped(`The user answered in their own words. ${said.join('; ')}`);
  }
  return { outcome: { outcome: 'answered', answers: questions.map(({ id, options }, index) => ({
    questionId: id,
    selectedOptionIds: answers[index]!.picks.flatMap((pick) => options.find(({ label }) => label === pick)?.id ?? []),
  })) } };
}

async function reviewPlan({ plan, overview }: z.infer<typeof planRequest>, turn: TurnContext, signal: AbortSignal) {
  const text = plan?.trim() ? plan : overview?.trim() || `${name} did not send the plan text.`;
  if (text.length > agentLimits.agentApprovalDetails) {
    turn.emitNotice?.(`${name} proposed a plan of ${Math.ceil(text.length / 1024)} KB. ` +
      `Yokai can show up to ${agentLimits.agentApprovalDetails / 1024} KB, so it did not accept it.`);
    return cancelled;
  }
  const choice = await turn.requestApproval(`${name} proposes this plan`, text, signal, 'plan');
  if (choice === 'approved') return { outcome: { outcome: 'accepted' } };
  if (typeof choice === 'object') return { outcome: { outcome: 'rejected', reason: `The user wants changes to the plan: ${choice.note}` } };
  return choice === 'denied' ? { outcome: { outcome: 'rejected', reason: 'The user rejected the plan.' } } : cancelled;
}

interface Todo { id: string; content: string; status: string }

/** Cursor's checklist, which it may send in parts. */
function todoList() {
  const todos = new Map<string, Todo>();
  return ({ todos: changed, merge }: z.infer<typeof todosRequest>, turn: TurnContext | undefined) => {
    if (!merge) todos.clear();
    for (const { id, content, status } of changed) {
      const known = todos.get(id);
      todos.set(id, { id, content: content ?? known?.content ?? '', status: status ?? known?.status ?? 'pending' });
    }
    turn?.emitPlan?.([...todos.values()].flatMap(({ content, status }): AgentPlanStep[] => {
      const label = content.trim().slice(0, agentActivityLimits.label);
      return label && (status === 'pending' || status === 'in_progress' || status === 'completed') ? [{ content: label, status }] : [];
    }).slice(0, agentActivityLimits.planSteps));
    return { outcome: { outcome: 'accepted', todos: [...todos.values()] } };
  };
}

/** A name of Yokai's own for the subagent messages taken out of the session updates. */
const subagentMethod = 'yokai/cursor_subagent';

/**
 * Cursor reports subagents as session updates of an earlier shape, which the ACP library refuses as unknown.
 * They are renamed on the way in so that they reach a handler of their own.
 */
export function withSubagentUpdates({ readable, writable }: Stream): Stream {
  return {
    writable,
    readable: readable.pipeThrough(new TransformStream({
      transform(message, controller) {
        controller.enqueue('method' in message && message.method === 'session/update' && !('id' in message) &&
          cursorSubagent.safeParse(message.params).success ? { ...message, method: subagentMethod } : message);
      },
    })),
  };
}

export function cursorExtensions(client: ClientApp, activeTurn: () => TurnContext | undefined,
  { planApproved, subagent }: { planApproved(): void; subagent(event: z.infer<typeof cursorSubagent>): void }) {
  const applyTodos = todoList();
  return client
    .onNotification(subagentMethod, cursorSubagent, ({ params }) => { subagent(params); })
    .onRequest('cursor/ask_question', askRequest, ({ params, signal }) => {
      const turn = activeTurn();
      return turn ? answerQuestions(params, turn, signal) : cancelled;
    })
    .onRequest('cursor/create_plan', planRequest, async ({ params, signal }) => {
      const turn = activeTurn();
      const reply = turn ? await reviewPlan(params, turn, signal) : cancelled;
      if (reply.outcome.outcome === 'accepted') planApproved();
      return reply;
    })
    // Cursor documents the next three as notifications, and some builds send them as requests. Both are taken.
    .onRequest('cursor/update_todos', todosRequest, ({ params }) => applyTodos(params, activeTurn()))
    .onNotification('cursor/update_todos', todosRequest, ({ params }) => { applyTodos(params, activeTurn()); })
    .onRequest('cursor/task', taskRequest, ({ params: { agentId, durationMs } }) =>
      ({ outcome: { outcome: 'completed', ...(agentId && { agentId }), ...(durationMs != null && { durationMs }) } }))
    .onNotification('cursor/task', taskRequest, () => {})
    .onRequest('cursor/generate_image', imageRequest, ({ params: { filePath } }) => {
      showImage(filePath, activeTurn());
      return { outcome: { outcome: 'generated', ...(filePath && { filePath }) } };
    })
    .onNotification('cursor/generate_image', imageRequest, ({ params: { filePath } }) => { showImage(filePath, activeTurn()); });
}

/** A failed picture is reported by its bare file name, which names nothing to show. */
function showImage(filePath: string | null | undefined, turn: TurnContext | undefined) {
  if (filePath && path.isAbsolute(filePath) && filePath.length <= agentActivityLimits.toolDetails && !filePath.includes('\0')) {
    turn?.emitImage?.(filePath);
  }
}
