import { mkdtemp, realpath, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import type { ExternalAgentFactory, ExternalTextTask } from './adapter';

export async function externalText(create: ExternalAgentFactory, modelId: string | undefined, purpose: ExternalTextTask,
  prompt: string, limit: number, signal: AbortSignal, folder?: string) {
  signal.throwIfAborted();
  // A review is given the code to read. The others work from their prompt, in an empty folder.
  const workspace = folder ?? await mkdtemp(path.join(tmpdir(), `yokai-acp-${purpose}-`));
  try {
    const cwd = await realpath(workspace);
    signal.throwIfAborted();
    const thread = create(cwd, [], () => {}, modelId, purpose);
    let output = '';
    try {
      await thread.run({ prompt, scenario: 'reply' }, {
        signal,
        emitText: (chunk) => { output += chunk.slice(0, limit + 1 - output.length); },
        requestApproval: async () => 'denied',
      });
      signal.throwIfAborted();
      return output;
    } finally {
      await thread.close();
    }
  } finally {
    if (!folder) await rm(workspace, { recursive: true, force: true });
  }
}
