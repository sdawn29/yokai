import type { Actions } from '@yokai/workbench-contract';

export function modelSettingsFromCatalog(catalog: Actions['listAgentModels']['result'] | null, modelId?: string) {
  if (!catalog) return null;
  const selectedModel = modelId ?? catalog.current;
  const current = catalog.current === selectedModel;
  const entry = catalog.modelEfforts.find((model) => model.modelId === selectedModel);
  const effort = (current ? catalog.effort : undefined) ?? (entry && { options: entry.options });
  const contextLength = current ? catalog.contextLength : undefined;
  return effort || contextLength ? { effort, contextLength } : null;
}
