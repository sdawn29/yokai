import { access, constants, stat } from 'node:fs/promises';
import path from 'node:path';

/** What tells a program who the person is, where its settings are and how to reach the network. Never a token. */
const passed = ['HOME', 'USER', 'TMPDIR', 'XDG_CONFIG_HOME', 'GLAB_CONFIG_DIR',
  'HTTP_PROXY', 'HTTPS_PROXY', 'NO_PROXY', 'http_proxy', 'https_proxy', 'no_proxy'];

async function isProgram(file: string) {
  try {
    await access(file, constants.X_OK);
    return (await stat(file)).isFile();
  } catch {
    return false;
  }
}

/** The environment of an extension that names programs. One that names none gets none. */
export async function programEnvironment(programs: readonly string[] | undefined, env: NodeJS.ProcessEnv,
  fallback: readonly string[], system: readonly string[]): Promise<Record<string, string>> {
  if (!programs?.length) return {};
  const search = [...(env.PATH ?? '').split(path.delimiter).filter((folder) => path.isAbsolute(folder)), ...fallback];
  const found = await Promise.all(programs.map(async (name) => {
    for (const folder of search) if (await isProgram(path.join(folder, name))) return folder;
    return undefined;
  }));
  return {
    ...Object.fromEntries(passed.flatMap((name) => env[name] ? [[name, env[name]]] : [])),
    // For `git fetch` over SSH. The agent holds the keys and is only asked to use them.
    ...(programs.includes('git') && env.SSH_AUTH_SOCK && { SSH_AUTH_SOCK: env.SSH_AUTH_SOCK }),
    PATH: [...new Set([...found.filter((folder) => folder !== undefined), ...fallback, ...system])].join(path.delimiter),
  };
}
