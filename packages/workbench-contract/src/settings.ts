import { z } from 'zod';
import { externalAgentProvider, nativeAgentProvider } from './agents';

export const settingsLimits = { modelName: 120, executablePath: 4096, maxPort: 65_535 } as const;
export const configuredModelName = z.string().trim().max(settingsLimits.modelName).regex(/^[\w./:-]*$/);
export const localModelPort = z.number().int().min(1).max(settingsLimits.maxPort);
export const executablePath = z.string().min(1).max(settingsLimits.executablePath).refine((value) => !value.includes('\0'));
export const localProviderSettings = z.strictObject({ model: configuredModelName, port: localModelPort });

const settingsSnapshot = z.strictObject({
  external: z.record(externalAgentProvider, z.strictObject({
    path: executablePath,
    enabled: z.boolean(),
    available: z.boolean(),
    overridden: z.boolean(),
    custom: z.boolean(),
  })),
  local: z.record(nativeAgentProvider, localProviderSettings.extend({
    enabled: z.boolean(),
    modelOverride: z.boolean(),
    portOverride: z.boolean(),
    configured: z.boolean(),
  })),
  loadError: z.string().optional(),
});

export type SettingsSnapshot = z.infer<typeof settingsSnapshot>;

export const providerId = z.enum([...externalAgentProvider.options, ...nativeAgentProvider.options]);
export const setupJobKind = z.enum(['install', 'signIn', 'update', 'model']);
const version = z.string().max(60);
const command = z.string().max(240);

const providerSetup = z.strictObject({
  provider: providerId,
  /** The agent's command-line tool runs, or the local server answers. */
  installed: z.boolean(),
  /** `unknown` when the agent cannot say, or was not asked. */
  signIn: z.enum(['in', 'out', 'unknown']).optional(),
  version: version.optional(),
  latest: version.optional(),
  /** A newer version that Yokai can install. */
  updatable: z.boolean(),
  /** Ollama only: whether the recommended model is downloaded. */
  recommendedModel: z.enum(['ready', 'missing']).optional(),
  installCommand: command.optional(),
  updateCommand: command.optional(),
});
const setupSnapshot = z.strictObject({
  providers: z.array(providerSetup).max(8),
  job: z.strictObject({
    provider: providerId,
    kind: setupJobKind,
    percent: z.number().int().min(0).max(100).optional(),
    /** Updates waiting for this one. */
    queued: z.array(externalAgentProvider).max(8),
  }).optional(),
  failures: z.array(z.strictObject({ provider: providerId, kind: setupJobKind, message: z.string().max(300) })).max(8),
  checking: z.boolean(),
  checkedAt: z.number().int().nonnegative().optional(),
  checkFailed: z.boolean(),
});
const providerUpdates = z.strictObject({
  updates: z.array(z.strictObject({ provider: externalAgentProvider, version, latest: version, command })).max(8),
  checking: z.boolean(),
});
export type ProviderId = z.infer<typeof providerId>;
export type SetupJobKind = z.infer<typeof setupJobKind>;
export type ProviderSetupState = z.infer<typeof providerSetup>;
export type SetupSnapshot = z.infer<typeof setupSnapshot>;
export type ProviderUpdates = z.infer<typeof providerUpdates>;

const oneAgent = z.strictObject({ provider: externalAgentProvider });

export const settingsActions = {
  getSetup: { args: z.undefined(), result: setupSnapshot },
  /** Asks first, then runs the vendor's install script. */
  installProvider: { args: oneAgent, result: setupSnapshot },
  /** Runs the agent's own sign-in, which opens the browser. */
  signInProvider: { args: oneAgent, result: setupSnapshot },
  /** Asks first, then downloads the recommended Ollama model. */
  installModel: { args: z.undefined(), result: setupSnapshot },
  /** Asks first, then runs each agent's own updater in turn. */
  updateProviders: {
    args: z.strictObject({ providers: z.array(externalAgentProvider).min(1).max(4) }),
    result: setupSnapshot,
  },
  cancelSetup: { args: z.undefined(), result: setupSnapshot },
  checkProviderUpdates: { args: z.undefined(), result: setupSnapshot },
  /** What the last check found. Starts nothing. */
  getProviderUpdates: { args: z.undefined(), result: providerUpdates },
  copyInstallCommand: { args: oneAgent, result: z.null() },
  openDownloadPage: { args: z.strictObject({ provider: nativeAgentProvider }), result: z.null() },
  getSettings: { args: z.undefined(), result: settingsSnapshot },
  pickAgentExecutable: { args: z.strictObject({ provider: externalAgentProvider }), result: settingsSnapshot },
  resetAgentExecutable: { args: z.strictObject({ provider: externalAgentProvider }), result: settingsSnapshot },
  setExternalProviderEnabled: { args: z.strictObject({ provider: externalAgentProvider, enabled: z.boolean() }), result: settingsSnapshot },
  saveLocalProvider: {
    args: localProviderSettings.partial().extend({ provider: nativeAgentProvider, enabled: z.boolean().optional() })
      .refine(({ model, port, enabled }) => model !== undefined || port !== undefined || enabled !== undefined),
    result: settingsSnapshot,
  },
};
