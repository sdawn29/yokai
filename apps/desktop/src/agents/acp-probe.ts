import type { ChildProcessByStdio } from 'node:child_process';
import { Readable, Writable } from 'node:stream';
import { YokaiError } from '@yokai/workbench-contract';
import type { ClientCapabilities, ClientContext, InitializeResponse } from '@agentclientprotocol/sdk' with { "resolution-mode": "import" };
import { acpLimits } from '../config/constants';
import { terminateAcpProcess } from './acp-thread';
import { agentEnvironment } from './executable';

type Acp = typeof import('@agentclientprotocol/sdk', { with: { "resolution-mode": "import" } });

/** A short-lived connection for reading what an ACP agent offers, outside any thread. */
export async function probeAcp<T>({ name, launch, signal, capabilities = {}, read }: {
  name: string;
  launch: (env: Record<string, string>) => ChildProcessByStdio<Writable, Readable, null>;
  signal: AbortSignal;
  capabilities?: ClientCapabilities;
  read: (agent: ClientContext, initialized: InitializeResponse, sdk: Acp) => T | Promise<T>;
}): Promise<T> {
  const sdk = await import('@agentclientprotocol/sdk');
  const env = await agentEnvironment();
  if (signal.aborted) throw new YokaiError('CANCELLED', 'Model discovery was cancelled.');
  const process = launch(env);
  const connection = sdk.client({ name: 'yokai' }).connect(sdk.ndJsonStream(
    Writable.toWeb(process.stdin), Readable.toWeb(process.stdout) as unknown as ReadableStream<Uint8Array>,
    { maxMessageBytes: acpLimits.maxMessageBytes },
  ));
  const cancel = () => connection.close(new YokaiError('CANCELLED', 'Model discovery was cancelled.'));
  const disconnected = () => connection.close(new YokaiError('HOST_EXITED', `${name} disconnected during model discovery.`));
  const timeout = setTimeout(() => connection.close(new YokaiError('TIMEOUT', `${name} model discovery timed out.`)), acpLimits.discoveryMs);
  process.once('error', disconnected);
  process.once('exit', disconnected);
  signal.addEventListener('abort', cancel, { once: true });
  try {
    const initialized = await connection.agent.request(sdk.methods.agent.initialize, {
      protocolVersion: sdk.PROTOCOL_VERSION,
      clientCapabilities: capabilities,
      clientInfo: { name: 'yokai', title: 'Yokai', version: '0.1.0' },
    });
    if (initialized.protocolVersion !== sdk.PROTOCOL_VERSION) throw new YokaiError('PROTOCOL', `${name} did not negotiate ACP v1.`);
    return await read(connection.agent, initialized, sdk);
  } catch (error) {
    if (error instanceof YokaiError) throw error;
    if (signal.aborted) throw new YokaiError('CANCELLED', 'Model discovery was cancelled.');
    if (error instanceof sdk.RequestError && error.code === sdk.RequestError.authRequired().code) {
      throw new YokaiError('FORBIDDEN', `Sign in with the ${name} CLI to load available models.`);
    }
    throw new YokaiError('INTERNAL', `Could not load ${name} models. Check that the CLI is signed in, then retry.`);
  } finally {
    clearTimeout(timeout);
    signal.removeEventListener('abort', cancel);
    connection.close();
    await terminateAcpProcess(process);
  }
}
