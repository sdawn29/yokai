import { spawn } from 'node:child_process';
import { tmpdir } from 'node:os';
import { Readable, Writable } from 'node:stream';
import { agentProviderNames, YokaiError } from '@yokai/workbench-contract';
import type { AgentModels, AgentModelSettings } from '@yokai/workbench-contract';
import { acpLimits, grokAcp } from '../config/constants';
import { agentEnvironment } from './executable';
import { acpThread, terminateAcpProcess } from './acp-thread';
import { grokPreview } from './grok-models';
import type { ToolRegistry } from './agent-tools';

export function launchGrok(executable: string, workspace: string, additionalRoots: readonly string[] = []) {
  const home = process.env[grokAcp.homeEnv];
  const folders = additionalRoots.flatMap((folder) => ['--add-dir', folder]);
  return spawn(executable, [...grokAcp.globalArgs, ...folders, ...grokAcp.agentArgs], {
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
    launch: () => launchGrok(executable, workspace, additionalRoots),
  });
}

/** Reads the account's models and their settings from the ACP handshake, without opening a session. */
export async function previewGrok(executable: string, signal: AbortSignal, modelId?: string) {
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
    return grokPreview(initialized._meta?.modelState, modelId);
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
