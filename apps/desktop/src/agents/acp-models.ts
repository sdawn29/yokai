import type { ChildProcessByStdio } from 'node:child_process';
import { Readable, Writable } from 'node:stream';
import { z } from 'zod';
import { agentProviderNames, YokaiError } from '@yokai/workbench-contract';
import type { ExternalAgentProvider } from '@yokai/workbench-contract';
import { acpLimits } from '../config/constants';
import { modelConfiguration, terminateAcpProcess } from './acp-thread';

const airModelMetadata = z.object({
  jetbrains: z.object({
    air: z.object({
      version: z.literal(1),
      reasoningEfforts: z.object({
        values: z.array(z.string().max(256).refine((value) => Boolean(value.trim()))).min(1).max(32),
        recommended: z.string().optional(),
      }),
    }),
  }),
});

export async function readAcpModelCatalog(provider: ExternalAgentProvider, launch: () => ChildProcessByStdio<Writable, Readable, null>,
  cwd: string, additionalDirectories: string[], signal: AbortSignal) {
  const name = agentProviderNames[provider];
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
      protocolVersion: sdk.PROTOCOL_VERSION,
      clientCapabilities: { _meta: {
        jetbrains: { air: { version: 1, capabilities: [] } },
        ...(provider === 'cursor' && { parameterizedModelPicker: true }),
      } },
      clientInfo: { name: 'yokai', title: 'Yokai', version: '0.1.0' },
    });
    if (initialized.protocolVersion !== sdk.PROTOCOL_VERSION) throw new YokaiError('PROTOCOL', `${name} did not negotiate ACP v1.`);
    const capabilities = initialized.agentCapabilities?.sessionCapabilities;
    if (!capabilities?.options) return null;
    if (additionalDirectories.length && !capabilities.additionalDirectories) {
      throw new YokaiError('FORBIDDEN', `This ${name} ACP version cannot preview models for all project folders.`);
    }
    const response = await agent.request(sdk.methods.agent.session.options, {
      cwd, ...(additionalDirectories.length ? { additionalDirectories } : {}),
    });
    const configuration = modelConfiguration(response.configOptions ?? [], { modes: provider === 'claude' });
    if (!configuration) return null;
    const { model, models } = configuration;
    const labels = new Map(models.effort?.options.map(({ id, name }) => [id, name]));
    const modelEfforts = model.entries.flatMap(({ value, _meta }) => {
      const metadata = airModelMetadata.safeParse(_meta);
      if (!metadata.success) return [];
      const { values, recommended } = metadata.data.jetbrains.air.reasoningEfforts;
      return [{
        modelId: value,
        options: [...new Set(values)].map((id) => ({
          id, name: labels.get(id) ?? id.trim().slice(0, 1).toUpperCase() + id.trim().slice(1, 120),
        })),
        recommended: recommended && values.includes(recommended) ? recommended : undefined,
      }];
    });
    return { ...models, modelEfforts };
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

export function modelSettingsFromCatalog(catalog: Awaited<ReturnType<typeof readAcpModelCatalog>>, modelId?: string) {
  if (!catalog) return null;
  const selectedModel = modelId ?? catalog.current;
  const current = catalog.current === selectedModel;
  const entry = catalog.modelEfforts.find((model) => model.modelId === selectedModel);
  const effort = (current ? catalog.effort : undefined) ?? (entry && { options: entry.options });
  const contextLength = current ? catalog.contextLength : undefined;
  return effort || contextLength ? { effort, contextLength } : null;
}
