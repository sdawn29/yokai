import { setTimeout as delay } from 'node:timers/promises';
import { YokaiError } from '@yokai/workbench-contract';
import { mockAgentConfig } from '../config/constants';
import type { AgentThread } from './adapter';

/** Predictable streaming with simulated approval and failure paths. */
export function mockAgent(): AgentThread {
  return {
    async run({ prompt, scenario }, { signal, requestApproval, emitText }) {
      await delay(mockAgentConfig.chunkDelayMs, undefined, { signal });
      emitText('Mock agent received your prompt. ');
      if (scenario === 'approval') {
        const decision = await requestApproval('Run a simulated workspace check.');
        signal.throwIfAborted();
        if (decision !== 'approved') {
          emitText(decision === 'denied' ? 'Approval denied. The simulated check was skipped.' : 'Approval expired. The simulated check was skipped.');
          return;
        }
        emitText('Approval received. ');
      }
      await delay(mockAgentConfig.chunkDelayMs, undefined, { signal });
      if (scenario === 'failure') throw new YokaiError('INTERNAL', 'The mock agent simulated a failure. Choose Reply and send another message.');
      emitText('Prompt: ' + prompt);
      await delay(mockAgentConfig.chunkDelayMs, undefined, { signal });
      emitText('\n\nMock response complete.');
    },
    close() {},
  };
}
