/** The agents and local models Yokai can use now, and the models they offer. */
import { lockdown } from '../agents/adapter';
import { nativeThread } from '../agents/native-thread';
import type { ToolRegistry } from '../agents/agent-tools';
import { lmStudio } from '../agents/lm-studio';
import { ollama } from '../agents/ollama';
import type { ExternalAgentFactory } from '../agents/adapter';
import { grokAgent } from '../agents/grok-adapter';
import { cursorAgent } from '../agents/cursor-adapter';
import { codexAgent } from '../agents/codex-adapter';
import { claudeAgent } from '../agents/claude-adapter';
import { actionSchemas, agentProviderNames, isExternalAgent, offeredNativeAgents, YokaiError } from '@yokai/workbench-contract';
import type {
  Actions, AgentModel, AgentProvider, NativeAgentProvider, ExternalAgentProvider, SettingsSnapshot,
} from '@yokai/workbench-contract';
import { folderTrust, ownFolders, preferences, storage } from './runtime';
import { manager } from './extensions';
import { desktopHost } from './host';

const browser = () => Boolean(desktopHost());
const agentTools: ToolRegistry = {
  browser,
  list: () => manager.snapshot().tools,
  invoke: (id, input, signal) => manager.tool(id, input, signal),
};
/** What local models are offered: nothing, when the person turned their tools off. */
const localTools: ToolRegistry = {
  list: () => preferences.get().localTools ? agentTools.list() : [],
  invoke: agentTools.invoke,
};
/** An agent not offered extension tools still gets Yokai's own: `show_html` and the browser. */
const noTools: ToolRegistry = { browser, list: () => [], invoke: agentTools.invoke };
const localAdapters = { ollama, lmstudio: lmStudio };
export function nativeProvider(provider: NativeAgentProvider, { enabled, configured, model, port }: SettingsSnapshot['local'][NativeAgentProvider]) {
  if (!enabled || !configured || !offeredNativeAgents.includes(provider)) return undefined;
  const adapter = localAdapters[provider](model, port);
  return {
    model: { id: model, name: model },
    adapter,
    create: (previousTurns: Parameters<typeof nativeThread>[2], summary: NonNullable<Parameters<typeof nativeThread>[4]>,
      helper?: Parameters<typeof nativeThread>[5]) => nativeThread(adapter, localTools, previousTurns, provider, summary, helper),
    async generateTitle(prompt: string, signal: AbortSignal) {
      const result = await adapter.reply([{ role: 'user', text: prompt }], [], { signal, emitText: () => {} });
      return result.calls?.length ? undefined : result.text;
    },
  };
}
interface AdapterStart {
  executable: string;
  workspace: string;
  roots: string[];
  modelsChanged: Parameters<ExternalAgentFactory>[2];
  model?: string;
  tools?: ToolRegistry;
  settings: Parameters<ExternalAgentFactory>[5];
  textOnly: boolean;
  /** Locked down: what a sandbox does not reach is off. */
  review: boolean;
  /** Has code to read. */
  readsCode: boolean;
  /** These are the person's folders, which they trusted, rather than one of Yokai's own. */
  trusted: boolean;
}

const externalAdapters: Record<ExternalAgentProvider, (start: AdapterStart) => ReturnType<ExternalAgentFactory>> = {
  grok: (s) => grokAgent(s.executable, s.workspace, s.roots, s.modelsChanged, s.model, s.tools, s.settings, s.trusted, s.review),
  codex: (s) => codexAgent(s.executable, s.workspace, s.roots, s.modelsChanged, s.model, s.tools, s.settings, s.textOnly, s.trusted, s.review),
  claude: (s) => claudeAgent(s.executable, s.workspace, s.roots, s.modelsChanged, s.model, s.tools, s.settings, s.readsCode ? 'review' : s.review ? 'write' : s.textOnly),
  cursor: (s) => cursorAgent(s.executable, s.workspace, s.roots, s.modelsChanged, s.model, s.tools,
    s.review ? { askMode: true } : s.settings, s.review),
};
export const activeProviders: Partial<Record<ExternalAgentProvider, {
  executable: string; controller: AbortController; factory: ExternalAgentFactory;
}>> = {};
type ModelPreview = Actions['listAgentModels']['result'];
export const catalogs = {
  grok: { models: new Map<string | undefined, ModelPreview>() },
  codex: { models: new Map<string | undefined, ModelPreview>() },
  claude: { models: new Map<string | undefined, ModelPreview>() },
  cursor: { models: new Map<string | undefined, ModelPreview>() },
} satisfies Record<ExternalAgentProvider, unknown>;

export function configureExternalProvider(provider: ExternalAgentProvider, { enabled, available, path }: SettingsSnapshot['external'][ExternalAgentProvider]) {
  const executable = enabled && available ? path : undefined;
  const previous = activeProviders[provider];
  if (previous?.executable === executable) return previous?.factory;

  previous?.controller.abort(new YokaiError('CANCELLED', `${agentProviderNames[provider]} settings changed.`));
  catalogs[provider].models.clear();

  if (!executable) {
    delete activeProviders[provider];
    return undefined;
  }
  const factory: ExternalAgentFactory = (workspace, roots, modelsChanged, model, purpose, settings) => {
    const trusted = !folderTrust.untrusted([workspace, ...roots]).length;
    // Every way of starting a thread asks first. This stops one that does not.
    if (!trusted && !purpose && !ownFolders.has(workspace)) {
      throw new YokaiError('FORBIDDEN', 'Yokai starts agents only in folders you trust.');
    }
    const { textOnly, locked, readsCode } = lockdown(purpose);
    return Object.assign(externalAdapters[provider]({ executable, workspace, roots, modelsChanged, model,
      tools: purpose ? undefined : preferences.get().shareTools ? agentTools : noTools, settings, textOnly, review: locked, readsCode, trusted: trusted && !locked }), { executable });
  };
  activeProviders[provider] = { executable, controller: new AbortController(), factory };
  return factory;
}

export function requireExternalProvider(provider: ExternalAgentProvider) {
  const active = activeProviders[provider];
  if (!active) throw new YokaiError('NOT_FOUND', `${agentProviderNames[provider]} is unavailable.`);
  return active;
}

export function requestedModel(provider: AgentProvider, modelId?: string, projectId?: string) {
  if (!modelId || !isExternalAgent(provider)) return;
  const models = knownCatalog(provider, projectId)?.options;
  const model = models?.find(({ id }) => id === modelId);
  if (!model) throw new YokaiError('INVALID_INPUT', `Choose a model from the current ${agentProviderNames[provider]} model list.`);
  return model;
}

function readCachedCatalog(provider: ExternalAgentProvider, projectId?: string) {
  const executable = activeProviders[provider]?.executable;
  if (!executable) return;
  try {
    return storage.readModelCatalog(provider, executable, projectId);
  } catch {
    return undefined;
  }
}

function cachedAgentCatalog(provider: ExternalAgentProvider, projectId?: string) {
  // The persisted cache is scoped to the executable and project, not the signed-in account.
  if (provider === 'codex') return;
  return actionSchemas.listAgentModels.result.safeParse(readCachedCatalog(provider, projectId)).data;
}

/** A project whose list has not been read yet starts from the one read outside any project. The agent checks the choice again. */
export function knownCatalog(provider: ExternalAgentProvider, projectId?: string): ModelPreview | undefined {
  return catalogs[provider].models.get(projectId) ?? cachedAgentCatalog(provider, projectId)
    ?? (projectId ? knownCatalog(provider) : undefined);
}

export function saveCatalog(provider: ExternalAgentProvider, executable: string, catalog: AgentModel[] | ModelPreview, projectId?: string) {
  try {
    storage.saveModelCatalog(provider, executable, catalog, projectId);
  } catch (error) {
    console.warn('Could not cache the agent model list', error);
  }
}
