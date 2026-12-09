import { accessSync, constants, statSync } from 'node:fs';
import path from 'node:path';
import { acpLimits } from '../config/constants';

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

export function agentEnvironment() {
  return Object.fromEntries(acpLimits.environment.flatMap((key) => {
    const value = process.env[key];
    return value === undefined ? [] : [[key, value]];
  }));
}
