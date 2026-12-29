/** Runs `gh` and `glab` as the person set them up. They hold the sign-in; Yokai never sees or asks for a token. */
import { execFile } from 'node:child_process';
import path from 'node:path';
import { setupConfig } from '../config/constants';
import { programPath } from '../service/login-path';
import { ProviderProblem, WriteProblem } from './provider';
import type { GitProvider } from './provider';

/** Who the person is, where the tools keep their settings and how to reach the network. Never a token. */
const passed = ['HOME', 'USER', 'TMPDIR', 'XDG_CONFIG_HOME', 'GH_CONFIG_DIR', 'GLAB_CONFIG_DIR',
  'HTTP_PROXY', 'HTTPS_PROXY', 'NO_PROXY', 'http_proxy', 'https_proxy', 'no_proxy'];

export async function toolEnvironment(env = process.env): Promise<NodeJS.ProcessEnv> {
  const folders = (await programPath()).split(path.delimiter).filter((folder) => path.isAbsolute(folder));
  return {
    ...Object.fromEntries(passed.flatMap((name) => env[name] ? [[name, env[name]]] : [])),
    PATH: [...new Set([...folders, ...setupConfig.fallbackDirectories, ...setupConfig.systemDirectories])].join(path.delimiter),
    GH_PROMPT_DISABLED: '1', GH_NO_UPDATE_NOTIFIER: '1', NO_COLOR: '1',
  };
}

/** `status` is set only when the program ended by itself, and `http` when it said how the host answered. */
export type Answer = { ok: boolean; out: string; missing: boolean; status?: number; http?: number };

/** Never throws for what the program did. What it printed as an error only chooses `http`, so it can never be shown. */
export async function ask(program: string, args: string[], signal: AbortSignal, extra?: NodeJS.ProcessEnv): Promise<Answer> {
  signal.throwIfAborted();
  const env = { ...await toolEnvironment(), ...extra };
  return new Promise((resolve) => {
    execFile(program, args, { signal, timeout: 20_000, maxBuffer: 32 * 1024 * 1024, env }, (error, out, said) => {
      const status = typeof error?.code === 'number' ? error.code : undefined;
      const http = status === undefined ? NaN : Number(/\(HTTP (\d{3})\)/.exec(said)?.[1]);
      resolve({ ok: !error, out, missing: error?.code === 'ENOENT', ...(status !== undefined && { status }), ...(http && { http }) });
    });
  });
}

/** `gh` ends with 4 when it has no sign-in for the host. */
const signedOut = ({ status, http }: Answer, provider: GitProvider) => http === 401 || (provider.id === 'github' && status === 4);

export function readProblem(answer: Answer, provider: GitProvider, host: string) {
  return new ProviderProblem(answer.missing ? 'no-tool' : signedOut(answer, provider) ? 'signin' : 'failed', { provider, host });
}

export function writeProblem(answer: Answer, provider: GitProvider, host: string) {
  if (answer.missing || signedOut(answer, provider)) return readProblem(answer, provider, host);
  // A program that was stopped or lost its connection may have sent it. Only the host's own no is a refusal.
  const { http = 0 } = answer;
  return new WriteProblem(http === 409 ? 'conflict' : http >= 400 && http < 500 ? 'refused' : 'unknown');
}

export function parse(text: string, provider: GitProvider, host: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    throw new ProviderProblem('failed', { provider, host });
  }
}

/** The number of a request that was just made. An answer without one leaves it open whether it was. */
export function created(out: string, field: string) {
  try {
    const id = (JSON.parse(out) as Record<string, unknown> | null)?.[field];
    if (typeof id === 'number' && Number.isSafeInteger(id) && id > 0) return id;
  } catch { /* Said below. */ }
  throw new WriteProblem('unknown');
}
