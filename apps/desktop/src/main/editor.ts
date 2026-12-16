import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { YokaiError } from '@yokai/workbench-contract';
import type { Preferences } from '@yokai/workbench-contract';

const editors = {
  vscode: { name: 'Visual Studio Code', command: 'code' },
  zed: { name: 'Zed', command: 'zed' },
  cursor: { name: 'Cursor', command: 'cursor' },
} as const;

/**
 * The command that shows a file in an editor. A file is never handed to the system to open as it likes,
 * because a script or app in a project would then run.
 */
export function editorCommand(editor: Preferences['editor'], filename: string, platform: NodeJS.Platform) {
  if (platform === 'darwin') return { file: '/usr/bin/open', args: editor === 'system' ? ['-t', filename] : ['-a', editors[editor].name, filename] };
  return editor === 'system' ? undefined : { file: editors[editor].command, args: [filename] };
}

export async function openInEditor(editor: Preferences['editor'], filename: string, showInFolder: (filename: string) => void) {
  const command = editorCommand(editor, filename, process.platform);
  if (!command) return showInFolder(filename);
  try {
    await promisify(execFile)(command.file, command.args, { timeout: 10_000 });
  } catch {
    throw new YokaiError('NOT_FOUND', editor === 'system' ? 'Could not open the file in a text editor.'
      : `Could not open ${editors[editor].name}. Check that it is installed, or choose another editor in Settings.`);
  }
}
