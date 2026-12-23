/** Asks an agent for its models, and says which a review may use. */
import { previewGrok } from '../agents/grok-adapter';
import { previewCursor } from '../agents/cursor-adapter';
import { previewCodex } from '../agents/codex-models';
import { claudeCatalog } from '../agents/claude-models';
import { loadClaudeSdk } from '../agents/claude-sdk';
import type { ReviewModels } from '../agents/review-run';
import { actionSchemas, isExternalAgent, YokaiError } from '@yokai/workbench-contract';
import type { AgentModel, ExternalAgentProvider, NativeAgentProvider } from '@yokai/workbench-contract';
import { agents } from './agents';
import { activeProviders, catalogs, knownCatalog, saveCatalog } from './providers';
import { preferences, projects } from './runtime';
import { withReadableRoots } from './workspaces';

export async function loadCatalog(provider: ExternalAgentProvider, executable: string, signal: AbortSignal, projectId?: string) {
  return withReadableRoots(projectId ? await projects.workspaces(projectId) : undefined, async ([workspace, ...additionalRoots]) => {
    if (!workspace) throw new YokaiError('NOT_FOUND', 'This project is unavailable.');
    signal.throwIfAborted();
    const models = provider === 'grok' ? await previewGrok(executable, signal)
      : provider === 'codex' ? await previewCodex(executable, workspace, signal)
      : provider === 'cursor' ? await previewCursor(executable, workspace, signal)
      : await claudeCatalog(loadClaudeSdk, executable, workspace, additionalRoots, signal);
    signal.throwIfAborted();
    const catalog = actionSchemas.listAgentModels.result.parse(models);
    catalogs[provider].models.set(projectId, catalog);
    if (provider !== 'codex') saveCatalog(provider, executable, catalog, projectId);
    return catalog;
  });
}

/** Under a view action's own limit, so a slow agent leaves the choice to itself and not an error. */
const waitMs = 10_000;
/** As many as one choice holds, the default always among them. */
function offered(models: readonly AgentModel[], model: string): ReviewModels {
  const shown = models.slice(0, 64);
  const own = models.find((item) => item.id === model);
  if (own && !shown.includes(own)) shown[63] = own;
  return { models: shown.map(({ id, name }) => ({ id, label: name })), model };
}

/** The models for a review, the person's own default marked. Read from the agent only when none is known. */
export async function reviewModels(id: ExternalAgentProvider | NativeAgentProvider): Promise<ReviewModels> {
  if (!isExternalAgent(id)) {
    // A local provider answers with the one model set for it.
    const model = agents.snapshot().nativeModels?.[id];
    return model ? offered([model], model.id) : {};
  }
  const active = activeProviders[id];
  if (!active) return {};
  const catalog = knownCatalog(id) ?? catalogs[id].models.values().next().value
    ?? await loadCatalog(id, active.executable, AbortSignal.any([active.controller.signal, AbortSignal.timeout(waitMs)])).catch(() => undefined);
  if (!catalog) return {};
  const wanted = preferences.get().models[id]?.modelId;
  return offered(catalog.options, catalog.options.some((model) => model.id === wanted) ? wanted! : catalog.current);
}
