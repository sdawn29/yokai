import { randomUUID } from 'node:crypto';
import { constants } from 'node:fs';
import { mkdir, open, rename, rm, writeFile } from 'node:fs/promises';
import { homedir } from 'node:os';
import path from 'node:path';
import { z } from 'zod';
import {
  configuredModelName, executablePath, externalAgentProvider, localModelPort, nativeAgentProvider, YokaiError,
} from '@yokai/workbench-contract';
import type { Actions, ExternalAgentProvider, SettingsSnapshot } from '@yokai/workbench-contract';
import { findAgentExecutable } from '../agents/executable';
import { externalProviderConfig, localProviderConfig, settingsStorage } from './constants';

/** Cursor became Grok Build. Its saved path names a CLI that Yokai no longer runs; the switch still applies. */
function migrateCursor(saved: unknown) {
  const parsed = z.looseObject({
    external: z.looseObject({ cursor: z.unknown() }),
    externalEnabled: z.looseObject({ cursor: z.unknown(), grok: z.unknown() }).partial().optional(),
  }).safeParse(saved);
  if (!parsed.success) return saved;
  const external: Record<string, unknown> = { ...parsed.data.external };
  delete external.cursor;
  const { cursor: enabled, ...externalEnabled } = parsed.data.externalEnabled ?? {};
  if (enabled !== undefined) externalEnabled.grok ??= enabled;
  return { ...parsed.data, external, ...(parsed.data.externalEnabled && { externalEnabled }) };
}

const storedSettings = z.strictObject({
  version: z.literal(1),
  external: z.partialRecord(externalAgentProvider, executablePath.refine(path.isAbsolute)),
  externalEnabled: z.partialRecord(externalAgentProvider, z.boolean()).optional(),
  local: z.partialRecord(nativeAgentProvider, z.strictObject({
    model: configuredModelName.optional(),
    port: localModelPort.optional(),
    enabled: z.boolean().optional(),
  })),
});
type StoredSettings = z.infer<typeof storedSettings>;
type ProviderSettings = Pick<SettingsSnapshot, 'external' | 'local'>;

function resolveSettings(saved: StoredSettings, env: NodeJS.ProcessEnv): ProviderSettings {
  const external = Object.fromEntries(externalAgentProvider.options.map((provider) => {
    const config = externalProviderConfig[provider];
    const override = env[config.executableEnv] || undefined;
    const defaultPath = path.join(homedir(), ...config.defaultExecutable);
    const savedPath = saved.external[provider];
    // Earlier versions saved the ACP bridge each provider ran through. Both now run their own CLI.
    const retired = provider === 'codex' ? /^codex-acp(?:\.exe)?$/i : provider === 'claude' ? /^claude-agent-acp(?:\.exe)?$/i : undefined;
    const selected = savedPath && retired?.test(path.basename(savedPath)) ? undefined : savedPath;
    const input = override ?? selected ?? defaultPath;
    const parsed = executablePath.safeParse(input);
    const effective = parsed.success ? parsed.data : defaultPath;
    return [provider, {
      path: effective, enabled: saved.externalEnabled?.[provider] ?? true,
      available: parsed.success && Boolean(findAgentExecutable(effective)),
      overridden: override !== undefined, custom: selected !== undefined,
    }];
  })) as SettingsSnapshot['external'];
  const local = Object.fromEntries(nativeAgentProvider.options.map((provider) => {
    const config = localProviderConfig[provider];
    const modelOverride = env[config.modelEnv];
    const portOverride = env[config.portEnv];
    const parsedModel = configuredModelName.safeParse(modelOverride ?? saved.local[provider]?.model ?? '');
    const parsedPort = localModelPort.safeParse(portOverride === undefined ? saved.local[provider]?.port ?? config.defaultPort
      : /^\d+$/.test(portOverride) ? Number(portOverride) : NaN);
    const model = parsedModel.success ? parsedModel.data : '';
    return [provider, {
      model, port: parsedPort.success ? parsedPort.data : config.defaultPort,
      enabled: saved.local[provider]?.enabled ?? true,
      modelOverride: modelOverride !== undefined, portOverride: portOverride !== undefined,
      configured: Boolean(model) && parsedPort.success,
    }];
  })) as SettingsSnapshot['local'];
  return { external, local };
}

export class SettingsStore {
  private saved: StoredSettings = { version: 1, external: {}, local: {} };
  private loaded = false;
  private loadError?: string;
  private pending = Promise.resolve();

  constructor(private readonly filename: string, private readonly env: NodeJS.ProcessEnv = process.env) {}

  async load() {
    try {
      const file = await open(this.filename, constants.O_RDONLY | constants.O_NONBLOCK).catch((error: unknown) => {
        if (error instanceof Error && 'code' in error && error.code === 'ENOENT') return undefined;
        throw error;
      });
      if (file) {
        try {
          const info = await file.stat();
          if (!info.isFile() || info.size > settingsStorage.fileBytes) throw new Error('Invalid settings file');
          const buffer = Buffer.alloc(info.size + 1);
          let length = 0;
          while (length < buffer.length) {
            const { bytesRead } = await file.read(buffer, length, buffer.length - length, length);
            if (bytesRead === 0) break;
            length += bytesRead;
          }
          if (length !== info.size) throw new Error('Settings file changed during read');
          this.saved = storedSettings.parse(migrateCursor(JSON.parse(buffer.toString('utf8', 0, length))));
        } finally {
          await file.close();
        }
      }
    } catch {
      this.loadError = 'Saved provider settings could not be read. Yokai preserved the settings file.';
    }
    this.loaded = true;
    return resolveSettings(this.saved, this.env);
  }

  snapshot(): SettingsSnapshot {
    const resolved = resolveSettings(this.saved, this.env);
    return {
      ...resolved,
      loadError: this.loadError,
    };
  }

  setExecutable(provider: ExternalAgentProvider, selected?: string) {
    return this.update((saved) => {
      if (this.env[externalProviderConfig[provider].executableEnv]) throw new YokaiError('FORBIDDEN', 'This executable is set by the launch environment.');
      if (selected !== undefined && (!executablePath.safeParse(selected).success || !findAgentExecutable(selected))) {
        throw new YokaiError('INVALID_INPUT', 'Choose a local executable file.');
      }
      const external = { ...saved.external };
      if (selected === undefined) delete external[provider];
      else external[provider] = selected;
      return { ...saved, external };
    });
  }

  setExternalEnabled({ provider, enabled }: Actions['setExternalProviderEnabled']['args']) {
    return this.update((saved) => ({
      ...saved, externalEnabled: { ...saved.externalEnabled, [provider]: enabled },
    }));
  }

  setLocal({ provider, model, port, enabled }: Actions['saveLocalProvider']['args']) {
    return this.update((saved) => {
      const config = localProviderConfig[provider];
      if ((model !== undefined && this.env[config.modelEnv] !== undefined) ||
        (port !== undefined && this.env[config.portEnv] !== undefined)) {
        throw new YokaiError('FORBIDDEN', 'This value is set by the launch environment.');
      }
      return {
        ...saved, local: { ...saved.local, [provider]: {
          ...saved.local[provider],
          ...(model === undefined ? {} : { model }),
          ...(port === undefined ? {} : { port }),
          ...(enabled === undefined ? {} : { enabled }),
        } },
      };
    });
  }

  flush() {
    return this.pending;
  }

  private update(change: (saved: StoredSettings) => StoredSettings) {
    const write = this.pending.then(async () => {
      if (!this.loaded || this.loadError) throw new YokaiError('FORBIDDEN', 'Provider settings are unavailable for editing.');
      const updated = storedSettings.parse(change(this.saved));
      const temporary = this.filename + '.' + randomUUID() + '.tmp';
      try {
        await mkdir(path.dirname(this.filename), { recursive: true });
        await writeFile(temporary, JSON.stringify(updated), { mode: 0o600, flag: 'wx', flush: true });
        await rename(temporary, this.filename);
      } catch {
        throw new YokaiError('INTERNAL', 'Could not save provider settings.');
      } finally {
        await rm(temporary, { force: true }).catch(() => {});
      }
      this.saved = updated;
      return this.snapshot();
    });
    this.pending = write.then(() => {}, () => {});
    return write;
  }
}
