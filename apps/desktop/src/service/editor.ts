import { execFile } from 'node:child_process';
import { access } from 'node:fs/promises';
import { homedir } from 'node:os';
import path from 'node:path';
import { promisify } from 'node:util';
import { YokaiError } from '@yokai/workbench-contract';
import type { Preferences } from '@yokai/workbench-contract';

const editors = {
  vscode: { name: 'Visual Studio Code', command: 'code' },
  cursor: { name: 'Cursor', command: 'cursor' },
  zed: { name: 'Zed', command: 'zed' },
  windsurf: { name: 'Windsurf', command: 'windsurf' },
  sublime: { name: 'Sublime Text', command: 'subl' },
  xcode: { name: 'Xcode', command: 'xed' },
} as const;

const exists = (file: string) => access(file).then(() => true, () => false);

/** The editors found on this computer and where each is: an app on macOS, a command on the path elsewhere. */
export async function installedEditors(platform: NodeJS.Platform = process.platform, env: NodeJS.ProcessEnv = process.env) {
  const first = async (files: string[]) => { for (const file of files) if (await exists(file)) return file; return undefined; };
  const found = await Promise.all(Object.entries(editors).map(async ([id, { name, command }]) => {
    if (platform === 'darwin') return { id, path: await first(['/Applications', path.join(homedir(), 'Applications')].map((folder) => path.join(folder, `${name}.app`))) };
    if (id === 'xcode') return { id, path: undefined };
    const folders = (env.PATH ?? '').split(path.delimiter).filter(Boolean);
    const names = platform === 'win32' ? [`${command}.cmd`, `${command}.exe`] : [command];
    return { id, path: await first(folders.flatMap((folder) => names.map((file) => path.join(folder, file)))) };
  }));
  return found.flatMap(({ id, path: location }) => location ? [{ id: id as keyof typeof editors, path: location }] : []);
}

/**
 * The command that shows files or folders in an editor. A file is never handed to the system to open as it likes,
 * because a script or app in a project would then run.
 */
export function editorCommand(editor: Preferences['editor'], targets: readonly string[], platform: NodeJS.Platform) {
  if (platform === 'darwin') return { file: '/usr/bin/open', args: editor === 'system' ? ['-t', ...targets] : ['-a', editors[editor].name, ...targets] };
  return editor === 'system' ? undefined : { file: editors[editor].command, args: [...targets] };
}

export async function openInEditor(editor: Preferences['editor'], targets: readonly string[], showInFolder: () => Promise<void>) {
  const command = editorCommand(editor, targets, process.platform);
  if (!command) return showInFolder();
  try {
    await promisify(execFile)(command.file, command.args, { timeout: 10_000 });
  } catch {
    throw new YokaiError('NOT_FOUND', editor === 'system' ? 'Could not open it in a text editor.'
      : `Could not open ${editors[editor].name}. Check that it is installed, or choose another editor in Settings.`);
  }
}
