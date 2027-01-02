import { accessSync, constants, statSync } from 'node:fs';
import path from 'node:path';
import { acpLimits } from '../config/constants';
import { programPath } from '../service/login-path';

export function findAgentExecutable(executable: string) {
  if (!path.isAbsolute(executable)) return undefined;
  try {
    if (!statSync(executable).isFile()) return undefined;
    accessSync(executable, constants.X_OK);
    return executable;
  } catch {
    return undefined;
  }
}

/** What an agent's process is given. Its PATH is the login shell's, as an npm install needs `node`, which an app opened from the Dock cannot find. */
export async function agentEnvironment(): Promise<Record<string, string>> {
  const environment = Object.fromEntries(acpLimits.environment.flatMap((key) => {
    const value = process.env[key];
    return value === undefined ? [] : [[key, value]];
  }));
  return { ...environment, PATH: await programPath() };
}
