/** What an extension asks an agent for. For a review Yokai asks the person, makes the copy and holds the limits. */
import { agentProviderNames, YokaiError } from '@yokai/workbench-contract';
import type { Confirmation, ExternalAgentProvider, NativeAgentProvider } from '@yokai/workbench-contract';
import type { ReviewAgent, ReviewInput, ReviewResult } from '@yokai/sdk';
import { acpLimits } from '../config/constants';
import type { ExternalAgentFactory } from './adapter';
import { externalText } from './external-text';
import type { NativeModel } from './native-thread';
import { readFindings, reviewPrompt } from './review-answer';
import { nativeReview } from './review-tools';

type Reviewer = ExternalAgentProvider | NativeAgentProvider;
const answerChars = 200_000;

/** What holds each agent back, said before it starts. */
const limits: Record<Reviewer, string> = {
  claude: 'Claude Code can only read and search the copy.',
  codex: 'Codex runs in its read-only sandbox without network. It can still read files outside the copy.',
  cursor: 'Cursor runs in its sandbox and Q&A mode, with your own settings. Commands and MCP servers you allowed there stay allowed, so text in the change could use them.',
  grok: 'Grok Build runs in its strict sandbox, with your own settings. It can still read system folders, and on a Mac your Library folder. Commands and MCP servers you allowed there stay allowed, so text in the change could use them. On macOS its network limit is weak.',
  ollama: 'The model can only read and search the copy, and runs on this computer.',
  lmstudio: 'The model can only read and search the copy, and runs on this computer.',
};

export type ReviewModels = Pick<ReviewAgent, 'models' | 'model'>;

export interface Reviews {
  list(): Promise<ReviewAgent[]>;
  review(extension: string, input: ReviewInput, signal: AbortSignal): Promise<ReviewResult>;
  /** Text from the instructions alone. One at a time. */
  write(instructions: string, signal: AbortSignal): Promise<string>;
  /** Stops the review that runs, and waits until its agent has ended and its copy is gone. */
  close(): Promise<void>;
}

export function createReviews({ agents, models, external, native, confirm, checkout, write }: {
  agents(): { id: Reviewer }[];
  /** What the agent offers. Nothing when its list cannot be read. */
  models(id: Reviewer): Promise<ReviewModels>;
  external(id: Reviewer): ExternalAgentFactory | undefined;
  native(id: Reviewer): NativeModel | undefined;
  confirm(question: Confirmation): Promise<boolean>;
  checkout<T>(folder: string, commit: string, signal: AbortSignal, use: (copy: string) => Promise<T>): Promise<T>;
  write(instructions: string, signal: AbortSignal): Promise<string>;
}): Reviews {
  let writing: { stop: AbortController; done: Promise<unknown> } | undefined;
  let active: { stop: AbortController; done: Promise<unknown> } | undefined;

  async function run(extension: string, input: ReviewInput, requested: AbortSignal, id: Reviewer) {
    const offered = await models(id);
    const chosen = offered.models?.find((item) => item.id === (input.model ?? offered.model));
    if (input.model && !chosen) throw new YokaiError('INVALID_INPUT', `${agentProviderNames[id]} does not offer that model.`);
    const factory = external(id);
    const model = native(id);
    const deadline = new AbortController();
    let timer: NodeJS.Timeout | undefined;
    const signal = AbortSignal.any([requested, deadline.signal]);
    try {
      const agreed = await confirm({
        title: `Let ${agentProviderNames[id]} review this change?`,
        details: [`Asked by ${extension}`, input.folder, input.commit.slice(0, 12), ...(chosen ? [`Model: ${chosen.label}`] : [])],
        body: `${limits[id]} Hooks and agent settings in the change are not used.${model ? '' : ' The code is sent to that agent’s model.'}`,
        confirm: 'Start review',
      });
      if (!agreed) throw new YokaiError('CANCELLED', 'The review was not started.');
      signal.throwIfAborted();
      timer = setTimeout(() => deadline.abort(), acpLimits.reviewMs);
      return await checkout(input.folder, input.commit, signal, async (copy) => {
        if (model) {
          const { answer, readCheckout } = await nativeReview(model, copy, input.instructions, input.changed, signal);
          return { findings: readFindings(answer, copy), readCheckout };
        }
        const answer = await externalText(factory!, chosen?.id, 'review', reviewPrompt(input.instructions, true), answerChars, signal, copy);
        return { findings: readFindings(answer, copy), readCheckout: true };
      });
    } catch (error) {
      if (requested.aborted) throw new YokaiError('CANCELLED', 'The review was stopped.');
      if (deadline.signal.aborted) throw new YokaiError('TIMEOUT', 'The review took longer than 10 minutes.');
      throw error;
    } finally {
      clearTimeout(timer);
    }
  }

  return {
    list: () => Promise.all(agents().map(async ({ id }) => ({ id, label: agentProviderNames[id], ...await models(id) }))),
    async review(extension, input, requested) {
      if (active) throw new YokaiError('BUSY', 'Another review is running.');
      const id = agents().find((agent) => agent.id === input.agent)?.id;
      if (!id || (!external(id) && !native(id))) throw new YokaiError('NOT_FOUND', 'That agent is not connected.');
      const stop = new AbortController();
      const done = run(extension, input, AbortSignal.any([requested, stop.signal]), id);
      active = { stop, done };
      try {
        return await done;
      } finally {
        active = undefined;
      }
    },
    async write(instructions, requested) {
      if (writing) throw new YokaiError('BUSY', 'An agent is already writing.');
      const stop = new AbortController();
      const done = write(instructions, AbortSignal.any([requested, stop.signal]));
      writing = { stop, done };
      try {
        return await done;
      } finally {
        writing = undefined;
      }
    },
    async close() {
      active?.stop.abort();
      writing?.stop.abort();
      await Promise.allSettled([active?.done, writing?.done]);
    },
  };
}
