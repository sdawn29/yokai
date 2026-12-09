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
    available: z.boolean(),
    overridden: z.boolean(),
    custom: z.boolean(),
  })),
  local: z.record(nativeAgentProvider, localProviderSettings.extend({
    modelOverride: z.boolean(),
    portOverride: z.boolean(),
    configured: z.boolean(),
  })),
  restartRequired: z.boolean(),
  loadError: z.string().optional(),
});

export type SettingsSnapshot = z.infer<typeof settingsSnapshot>;
export const settingsActions = {
  getSettings: { args: z.undefined(), result: settingsSnapshot },
  pickAgentExecutable: { args: z.strictObject({ provider: externalAgentProvider }), result: settingsSnapshot },
  resetAgentExecutable: { args: z.strictObject({ provider: externalAgentProvider }), result: settingsSnapshot },
  saveLocalProvider: {
    args: localProviderSettings.partial().extend({ provider: nativeAgentProvider })
      .refine(({ model, port }) => model !== undefined || port !== undefined),
    result: settingsSnapshot,
  },
  restartToApplySettings: { args: z.undefined(), result: z.null() },
};
