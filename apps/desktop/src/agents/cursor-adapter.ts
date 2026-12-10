import { execFile, spawn } from 'node:child_process';
import { tmpdir } from 'node:os';
import { promisify, stripVTControlCharacters } from 'node:util';
import { agentModelCatalogSchema, YokaiError } from '@yokai/workbench-contract';
import type { AgentModels, AgentModelSettings } from '@yokai/workbench-contract';
import { acpLimits, cursorAcp } from '../config/constants';
import { agentEnvironment } from './executable';
import { acpThread } from './acp-thread';
import type { ToolRegistry } from './agent-tools';

const executeFile = promisify(execFile);

export function launchCursor(executable: string, workspace: string, additionalRoots: string[], model?: string) {
  const args = additionalRoots.flatMap((root) => [cursorAcp.additionalRootFlag, root]);
  if (model) args.push(`${cursorAcp.modelFlag}=${model}`);
  return spawn(executable, [...args, ...cursorAcp.args], {
    cwd: workspace,
    env: agentEnvironment(),
    stdio: ['pipe', 'pipe', 'ignore'],
  });
}

export function cursorAgent(executable: string, workspace: string, additionalRoots: string[],
  modelsChanged: (models?: AgentModels) => void, initialModel?: string, tools?: ToolRegistry, initialSettings?: AgentModelSettings) {
  return acpThread({
    provider: 'cursor', workspace, initialModel, initialSettings, modelsChanged, tools,
    launch: () => launchCursor(executable, workspace, additionalRoots, initialModel),
  });
}

export async function listCursorModels(executable: string, signal: AbortSignal) {
  let stdout: string;
  try {
    ({ stdout } = await executeFile(executable, [...cursorAcp.modelCatalogArgs], {
      cwd: tmpdir(), env: { ...agentEnvironment(), NO_COLOR: '1' }, signal,
      timeout: acpLimits.setupMs, killSignal: 'SIGKILL', maxBuffer: acpLimits.maxMessageBytes,
    }));
  } catch {
    if (signal.aborted) throw new YokaiError('CANCELLED', 'Model discovery was cancelled.');
    throw new YokaiError('INTERNAL', 'Could not load Cursor models. Check that Cursor CLI is signed in, then retry.');
  }

  const entries = new Map<string, string>();
  for (const line of stripVTControlCharacters(stdout).split('\n')) {
    const match = /^([a-z\d][^\s]*)\s+-\s+(.+)$/i.exec(line.trim());
    if (!match) continue;
    const [, id, name] = match;
    if (id && name && !entries.has(id)) entries.set(id, name);
  }
  const models = agentModelCatalogSchema.safeParse([...entries].map(([id, name]) => ({ id, name })));
  if (!models.success) throw new YokaiError('INVALID_OUTPUT', 'Cursor returned no readable model list. Check the CLI sign-in and version.');
  return models.data;
}
