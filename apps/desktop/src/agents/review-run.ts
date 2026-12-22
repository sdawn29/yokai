/** A review an extension asked for. Yokai asks the person, makes the copy and holds the limits. */
import { agentProviderNames, YokaiError } from '@yokai/workbench-contract';
import type { Confirmation, ExternalAgentProvider, NativeAgentProvider } from '@yokai/workbench-contract';
import type { ReviewAgent, ReviewInput, ReviewResult } from '@yokai/sdk';
import type { ExternalAgentFactory } from './adapter';
import { externalText } from './external-text';
import type { NativeModel } from './native-thread';
import { readFindings, reviewPrompt } from './review-answer';
import { nativeReview } from './review-tools';

type Reviewer = ExternalAgentProvider | NativeAgentProvider;
const reviewMs = 10 * 60_000;
const answerChars = 200_000;

/** What holds each agent back, said before it starts. */
const limits: Record<Reviewer, string> = {
  claude: 'Claude Code can only read and search the copy.',
  codex: 'Codex runs in its read-only sandbox without network. It can still read files outside the copy.',
  cursor: 'Cursor runs in its sandbox and Q&A mode, with your own settings. Commands and MCP servers you allowed there stay allowed, so text in the change could use them.',
  grok: 'Grok Build runs in its smallest sandbox. It keeps your own settings, and on macOS its network limit is weak.',
  ollama: 'The model can only read and search the copy, and runs on this computer.',
  lmstudio: 'The model can only read and search the copy, and runs on this computer.',
};

export interface Reviews {
  list(): ReviewAgent[];
  review(extension: string, input: ReviewInput, signal: AbortSignal): Promise<ReviewResult>;
}

export function createReviews({ agents, external, native, confirm, checkout }: {
  agents(): { id: Reviewer }[];
  external(id: Reviewer): ExternalAgentFactory | undefined;
  native(id: Reviewer): NativeModel | undefined;
  confirm(question: Confirmation): Promise<boolean>;
  checkout<T>(folder: string, commit: string, signal: AbortSignal, use: (copy: string) => Promise<T>): Promise<T>;
}): Reviews {
  let busy = false;
  return {
    list: () => agents().map(({ id }) => ({ id, label: agentProviderNames[id] })),
    async review(extension, input, requested) {
      if (busy) throw new YokaiError('BUSY', 'Another review is running.');
      const id = agents().find((agent) => agent.id === input.agent)?.id;
      const factory = id && external(id);
      const model = id && native(id);
      if (!id || (!factory && !model)) throw new YokaiError('NOT_FOUND', 'That agent is not connected.');
      busy = true;
      const deadline = new AbortController();
      let timer: NodeJS.Timeout | undefined;
      const signal = AbortSignal.any([requested, deadline.signal]);
      try {
        const agreed = await confirm({
          title: `Let ${agentProviderNames[id]} review this change?`,
          details: [`Asked by ${extension}`, input.folder, input.commit.slice(0, 12)],
          body: `${limits[id]} Hooks and agent settings in the change are not used.${model ? '' : ' The code is sent to that agent’s model.'}`,
          confirm: 'Start review',
        });
        if (!agreed) throw new YokaiError('CANCELLED', 'The review was not started.');
        signal.throwIfAborted();
        timer = setTimeout(() => deadline.abort(), reviewMs);
        return await checkout(input.folder, input.commit, signal, async (copy) => {
          if (model) {
            const { answer, readCheckout } = await nativeReview(model, copy, input.instructions, input.changed, signal);
            return { findings: readFindings(answer), readCheckout };
          }
          const answer = await externalText(factory!, undefined, 'review', reviewPrompt(input.instructions, true), answerChars, signal, copy);
          return { findings: readFindings(answer), readCheckout: true };
        });
      } catch (error) {
        if (requested.aborted) throw new YokaiError('CANCELLED', 'The review was stopped.');
        if (deadline.signal.aborted) throw new YokaiError('TIMEOUT', 'The review took longer than 10 minutes.');
        throw error;
      } finally {
        clearTimeout(timer);
        busy = false;
      }
    },
  };
}
