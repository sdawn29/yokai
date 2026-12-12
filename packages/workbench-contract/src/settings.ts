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

export const setupStepId = z.enum([
  'cursorCli', 'cursorLogin', 'codexAcp', 'codexCli', 'codexLogin', 'claudeAcp', 'claudeCli', 'claudeLogin',
  'ollamaApp', 'ollamaModel', 'lmStudioApp',
]);
const setupStep = z.strictObject({
  id: setupStepId,
  provider: z.enum([...externalAgentProvider.options, ...nativeAgentProvider.options]),
  title: z.string().max(80),
  detail: z.string().max(240),
  state: z.enum(['done', 'missing', 'unchecked']),
  command: z.string().max(240).optional(),
  install: z.boolean(),
  guide: z.boolean(),
});
const setupSnapshot = z.strictObject({
  steps: z.array(setupStep).max(24),
  installing: z.strictObject({ id: setupStepId, percent: z.number().int().min(0).max(100).optional() }).optional(),
  failure: z.strictObject({ id: setupStepId, message: z.string().max(300) }).optional(),
});
export type SetupStepId = z.infer<typeof setupStepId>;
export type SetupStep = z.infer<typeof setupStep>;
export type SetupSnapshot = z.infer<typeof setupSnapshot>;

export const settingsActions = {
  getSetup: { args: z.undefined(), result: setupSnapshot },
  installSetupStep: { args: z.strictObject({ id: setupStepId }), result: setupSnapshot },
  cancelSetupInstall: { args: z.undefined(), result: setupSnapshot },
  copySetupCommand: { args: z.strictObject({ id: setupStepId }), result: z.null() },
  openSetupGuide: { args: z.strictObject({ id: setupStepId }), result: z.null() },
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
