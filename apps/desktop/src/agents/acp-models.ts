import type { ChildProcessByStdio } from 'node:child_process';
import { Readable, Writable } from 'node:stream';
import { YokaiError } from '@yokai/workbench-contract';
import { acpLimits } from '../config/constants';
import { modelConfiguration, terminateAcpProcess } from './acp-thread';

export async function listAcpModels(name: string, launch: () => ChildProcessByStdio<Writable, Readable, null>,
  cwd: string, additionalDirectories: string[], signal: AbortSignal) {
  const sdk = await import('@agentclientprotocol/sdk/unstable');
  signal.throwIfAborted();
  const process = launch();
  const connection = sdk.client({ name: 'yokai' }).connect(sdk.ndJsonStream(
    Writable.toWeb(process.stdin), Readable.toWeb(process.stdout) as unknown as ReadableStream<Uint8Array>,
    { maxMessageBytes: acpLimits.maxMessageBytes },
  ));
  const cancel = () => connection.close(new YokaiError('CANCELLED', `${name} model discovery was cancelled.`));
  const disconnected = () => connection.close(new YokaiError('HOST_EXITED', `${name} ACP disconnected during model discovery.`));
  const timeout = setTimeout(() => connection.close(new YokaiError('TIMEOUT', `${name} model discovery timed out.`)), acpLimits.setupMs);
  process.once('error', disconnected);
  process.once('exit', disconnected);
  signal.addEventListener('abort', cancel, { once: true });
  try {
    const { agent } = connection;
    const initialized = await agent.request(sdk.methods.agent.initialize, {
      protocolVersion: sdk.PROTOCOL_VERSION, clientCapabilities: {},
      clientInfo: { name: 'yokai', title: 'Yokai', version: '0.1.0' },
    });
    if (initialized.protocolVersion !== sdk.PROTOCOL_VERSION) throw new YokaiError('PROTOCOL', `${name} did not negotiate ACP v1.`);
    const capabilities = initialized.agentCapabilities?.sessionCapabilities;
    if (!capabilities?.options) throw new YokaiError('FORBIDDEN', `This ${name} ACP version does not expose a pre-session model list.`);
    if (additionalDirectories.length && !capabilities.additionalDirectories) {
      throw new YokaiError('FORBIDDEN', `This ${name} ACP version cannot preview models for all project folders.`);
    }
    const response = await agent.request(sdk.methods.agent.session.options, {
      cwd, ...(additionalDirectories.length ? { additionalDirectories } : {}),
    });
    const models = modelConfiguration(response.configOptions ?? [])?.models.options;
    if (!models) throw new YokaiError('INVALID_OUTPUT', `${name} returned no readable model list.`);
    return models;
  } catch (error) {
    if (error instanceof YokaiError) throw error;
    if (error instanceof sdk.RequestError && error.code === sdk.RequestError.authRequired().code) {
      throw new YokaiError('FORBIDDEN', `Sign in with the ${name} CLI to load available models.`);
    }
    throw new YokaiError('INTERNAL', `Could not load ${name} models. Check the CLI sign-in and retry.`);
  } finally {
    clearTimeout(timeout);
    signal.removeEventListener('abort', cancel);
    connection.close();
    await terminateAcpProcess(process);
  }
}
