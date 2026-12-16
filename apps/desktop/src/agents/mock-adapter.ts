import { setTimeout as delay } from 'node:timers/promises';
import { YokaiError } from '@yokai/workbench-contract';
import { mockAgentConfig } from '../config/constants';
import type { AgentThread, TurnContext } from './adapter';

/** Simulated reasoning and tool calls for trying the Activity timeline. Nothing is read, written or run. */
async function mockActivity({ signal, emitThought, emitPlan, emitTool, emitText, requestApproval }: TurnContext) {
  const pause = () => delay(mockAgentConfig.chunkDelayMs, undefined, { signal });
  const command = 'pnpm --filter @yokai/desktop test -- --test-name-pattern="sample" --reporter=spec --test-concurrency=1 --test-timeout=60000 && git status --short && echo done';
  await pause();
  emitPlan?.([{ content: 'Find why the test is flaky', status: 'in_progress' }, { content: 'Check the fix', status: 'pending' }]);
  emitThought?.('It only fails on a second run, so something must survive between tests.');
  await pause();
  emitTool?.({ id: 'mock-read', title: 'Read sample test', kind: 'read', status: 'in_progress', paths: [{ path: 'sample.test.ts', line: 12 }] });
  await pause();
  emitTool?.({ id: 'mock-read', status: 'completed' });
  emitThought?.('Both tests open the same file. A temporary directory for each removes the shared state.');
  await pause();
  emitTool?.({
    id: 'mock-edit', title: 'Edit sample test', kind: 'edit', status: 'completed', paths: [{ path: 'sample.test.ts' }],
    diffs: [{ path: 'sample.test.ts', before: "const file = 'shared.db';\n", after: "const dir = await makeTempDir();\nconst file = join(dir, 'test.db');\n" }],
  });
  await pause();
  emitTool?.({ id: 'mock-run', title: 'Run tests', kind: 'execute', status: 'pending', command });
  const decision = await requestApproval('Run the simulated tests.', command, undefined, undefined, { command });
  signal.throwIfAborted();
  if (decision !== 'approved') {
    emitTool?.({ id: 'mock-run', status: 'failed', terminalOutput: 'Not run.' });
    emitText('The simulated tests were not run, so the change is unverified.');
    return;
  }
  emitTool?.({ id: 'mock-run', status: 'in_progress', terminalOutput: 'running 2 tests\n' });
  await pause();
  emitTool?.({ id: 'mock-run', status: 'completed', terminalOutput: 'running 2 tests\n2 passed\n' });
  emitPlan?.([{ content: 'Find why the test is flaky', status: 'completed' }, { content: 'Check the fix', status: 'completed' }]);
  emitText('Mock activity complete. No files were changed and no command ran.');
}

/** Predictable streaming with simulated approval and failure paths. */
export function mockAgent(): AgentThread {
  return {
    watchCommands: (listener) => listener([{ name: 'summarize', description: 'Summarize this thread' }]),
    async run({ prompt, scenario }, context) {
      const { signal, requestApproval, emitText } = context;
      if (scenario === 'activity') return mockActivity(context);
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
