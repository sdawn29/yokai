import { spawn } from 'node:child_process';
import { tmpdir } from 'node:os';
import { Readable, Writable } from 'node:stream';
import { z } from 'zod';
import { agentModelCatalogSchema, agentProviderNames, YokaiError } from '@yokai/workbench-contract';
import type { AgentModels, AgentModelSettings } from '@yokai/workbench-contract';
import { acpLimits, grokAcp } from '../config/constants';
import { agentEnvironment } from './executable';
import { acpThread, terminateAcpProcess } from './acp-thread';
import type { ToolRegistry } from './agent-tools';

export function launchGrok(executable: string, workspace: string) {
  const home = process.env[grokAcp.homeEnv];
  return spawn(executable, [...grokAcp.args], {
    cwd: workspace,
    env: { ...agentEnvironment(), ...(home && { [grokAcp.homeEnv]: home }) },
    stdio: ['pipe', 'pipe', 'ignore'],
  });
}

export function grokAgent(executable: string, workspace: string, additionalRoots: string[],
  modelsChanged: (models?: AgentModels) => void, initialModel?: string, tools?: ToolRegistry, initialSettings?: AgentModelSettings) {
  return acpThread({
    provider: 'grok', workspace, additionalDirectories: additionalRoots, initialModel, initialSettings, modelsChanged, tools,
    authMethods: grokAcp.authMethods,
    launch: () => launchGrok(executable, workspace),
  });
}

/** Grok Build's extension to the initialize response. `grok models` prints IDs only, this has names too. */
const modelState = z.object({
  availableModels: z.array(z.object({ modelId: z.string(), name: z.string().optional() })),
});

/** Reads the account's models from the ACP handshake, without opening a session. */
export async function listGrokModels(executable: string, signal: AbortSignal) {
  const name = agentProviderNames.grok;
  const sdk = await import('@agentclientprotocol/sdk');
  if (signal.aborted) throw new YokaiError('CANCELLED', 'Model discovery was cancelled.');
  const process = launchGrok(executable, tmpdir());
  const connection = sdk.client({ name: 'yokai' }).connect(sdk.ndJsonStream(
    Writable.toWeb(process.stdin), Readable.toWeb(process.stdout) as unknown as ReadableStream<Uint8Array>,
    { maxMessageBytes: acpLimits.maxMessageBytes },
  ));
  const cancel = () => connection.close(new YokaiError('CANCELLED', 'Model discovery was cancelled.'));
  const disconnected = () => connection.close(new YokaiError('HOST_EXITED', `${name} disconnected during model discovery.`));
  const timeout = setTimeout(() => connection.close(new YokaiError('TIMEOUT', `${name} model discovery timed out.`)), acpLimits.setupMs);
  process.once('error', disconnected);
  process.once('exit', disconnected);
  signal.addEventListener('abort', cancel, { once: true });
  try {
    const initialized = await connection.agent.request(sdk.methods.agent.initialize, {
      protocolVersion: sdk.PROTOCOL_VERSION,
      clientCapabilities: {},
      clientInfo: { name: 'yokai', title: 'Yokai', version: '0.1.0' },
    });
    if (initialized.protocolVersion !== sdk.PROTOCOL_VERSION) throw new YokaiError('PROTOCOL', `${name} did not negotiate ACP v1.`);
    const advertised = initialized.authMethods ?? [];
    if (advertised.length && !advertised.some(({ id }) => grokAcp.authMethods.some((method) => method === id))) {
      throw new YokaiError('FORBIDDEN', `Sign in with the ${name} CLI to load available models.`);
    }
    const entries = new Map<string, string>();
    for (const { modelId, name: label } of modelState.safeParse(initialized._meta?.modelState).data?.availableModels ?? []) {
      if (!entries.has(modelId)) entries.set(modelId, label?.trim().slice(0, 120) || modelId.slice(0, 120));
    }
    const models = agentModelCatalogSchema.safeParse([...entries].map(([id, label]) => ({ id, name: label })));
    if (!models.success) throw new YokaiError('INVALID_OUTPUT', `${name} returned no readable model list. Check the CLI sign-in and version.`);
    return models.data;
  } catch (error) {
    if (error instanceof YokaiError) throw error;
    if (signal.aborted) throw new YokaiError('CANCELLED', 'Model discovery was cancelled.');
    throw new YokaiError('INTERNAL', `Could not load ${name} models. Check that the CLI is signed in, then retry.`);
  } finally {
    clearTimeout(timeout);
    signal.removeEventListener('abort', cancel);
    connection.close();
    await terminateAcpProcess(process);
  }
}
