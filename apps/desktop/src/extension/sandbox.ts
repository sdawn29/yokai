/** The macOS sandbox of an extension that names no programs. The system enforces it on everything in the process. */
import { realpathSync } from 'node:fs';
import path from 'node:path';

export const sandboxProgram = '/usr/bin/sandbox-exec';

/** A program runs with the person's files and accounts, so an extension that names one cannot be held in. */
export const confines = (manifest: { programs?: readonly string[] }, platform: NodeJS.Platform = process.platform) =>
  platform === 'darwin' && !manifest.programs?.length;

/** The folder the program's own files are in: its app, or the libraries beside a plain Node. */
function installation(execPath: string) {
  const app = execPath.indexOf('.app/');
  if (app >= 0) return [execPath.slice(0, app + 4)];
  const prefix = path.dirname(path.dirname(execPath));
  // Homebrew's Node loads libraries from its neighbours.
  return [path.join(prefix, 'lib'), ...['/opt/homebrew', '/usr/local'].flatMap((root) => ['Cellar', 'opt', 'lib'].map((name) => path.join(root, name)))];
}

/** Where the extension host and what it imports are. */
function hostCode() {
  const imported = ['zod', 'ajv', '@yokai/sdk', '@yokai/workbench-contract'].map((name) => {
    const file = realpathSync(require.resolve(name));
    const modules = file.indexOf(`${path.sep}node_modules${path.sep}`);
    // One of this repository's own packages is found by its folder, which holds its `dist`.
    return modules >= 0 ? file.slice(0, modules + '/node_modules'.length) : path.dirname(path.dirname(file));
  });
  return [path.resolve(__dirname, '..'), ...imported];
}

/** Node looks above each file for its `package.json`, and fails when it may not. Only those files, not their folders. */
function packagesAbove(folders: readonly string[]) {
  const above = new Set<string>();
  for (let folder of folders) {
    while (folder !== path.dirname(folder)) {
      folder = path.dirname(folder);
      above.add(path.join(folder, 'package.json'));
    }
  }
  return [...above];
}

/**
 * Everything is refused but reading the system, the program, the host and the extension's own folder.
 * So there is no network, no writing, no other program and no Keychain. Whether a path exists stays visible.
 */
export function sandboxArguments(root: string, execPath: string) {
  const program = realpathSync(execPath);
  const readable = [...new Set([realpathSync(root), ...installation(program), ...hostCode()])];
  const quoted = (value: string) => JSON.stringify(value);
  const profile = [
    '(version 1)',
    '(deny default)',
    `(allow process-exec (literal ${quoted(program)}))`,
    '(allow signal (target self))',
    '(allow sysctl-read)',
    '(allow file-read-metadata)',
    '(allow file-read* (literal "/") (subpath "/System") (subpath "/usr/lib") (subpath "/usr/share") (subpath "/private/var/db/timezone")',
    '  (literal "/dev/null") (literal "/dev/random") (literal "/dev/urandom")',
    `  ${readable.map((folder) => `(subpath ${quoted(folder)})`).join(' ')}`,
    `  ${packagesAbove(readable).map((file) => `(literal ${quoted(file)})`).join(' ')})`,
    '(allow file-write-data (literal "/dev/null"))',
  ].join('\n');
  return ['-p', profile, program];
}
