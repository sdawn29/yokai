/** A review by a local model: its own loop, with tools that only read the folder. */
import { open, readdir } from 'node:fs/promises';
import path from 'node:path';
import { YokaiError } from '@yokai/workbench-contract';
import { workspacePath } from '../projects/activity-file';
import type { NativeModel, ToolCall } from './native-thread';
import type { ToolDefinition } from './agent-tools';
import { reviewPrompt } from './review-answer';

const resultChars = 32_768;
const calls = 40;
const changedChars = 100_000;
const matches = 100;

const tool = (name: string, description: string, field: string, about: string): ToolDefinition => ({
  name, description, schema: { type: 'object', properties: { [field]: { type: 'string', description: about } }, required: [field], additionalProperties: false },
});
const tools = [
  tool('list_files', 'Lists one folder. Folders end in /.', 'path', 'Folder from the repository root, or "."'),
  tool('read_file', 'Reads one file.', 'path', 'File from the repository root'),
  tool('search_files', 'Finds lines that contain the text.', 'text', 'Text to find'),
];

/** The start of a file, or nothing for one that is not text. The copy holds no links. */
async function text(filename: string, limit: number) {
  const handle = await open(filename, 'r');
  try {
    const buffer = Buffer.alloc(limit);
    const { bytesRead } = await handle.read(buffer, 0, limit, 0);
    const read = buffer.subarray(0, bytesRead);
    return read.includes(0) ? undefined : read.toString('utf8');
  } finally {
    await handle.close();
  }
}

async function search(root: string, wanted: string, signal: AbortSignal) {
  const found: string[] = [];
  const folders = [root];
  for (let folder = folders.pop(); folder && found.length < matches; folder = folders.pop()) {
    for (const entry of await readdir(folder, { withFileTypes: true })) {
      signal.throwIfAborted();
      const at = path.join(folder, entry.name);
      if (entry.isDirectory()) folders.push(at);
      if (!entry.isFile()) continue;
      const lines = (await text(at, 262_144))?.split('\n') ?? [];
      for (const [index, line] of lines.entries()) {
        if (found.length < matches && line.includes(wanted)) found.push(`${path.relative(root, at)}:${index + 1}: ${line.slice(0, 200)}`);
      }
    }
  }
  return found.join('\n') || 'No matches.';
}

async function answer(root: string, { name, args }: ToolCall, signal: AbortSignal) {
  try {
    if (name === 'search_files' && typeof args.text === 'string' && args.text) return await search(root, args.text, signal);
    if ((name === 'list_files' || name === 'read_file') && typeof args.path === 'string') {
      const { filename } = workspacePath([root], args.path, name === 'list_files');
      if (name === 'read_file') return await text(filename, resultChars) ?? 'This is not a text file.';
      return (await readdir(filename, { withFileTypes: true }))
        .map((entry) => entry.isDirectory() ? `${entry.name}/` : entry.name).join('\n') || 'This folder is empty.';
    }
    return `There is no tool ${name} with these arguments.`;
  } catch (error) {
    signal.throwIfAborted();
    return error instanceof YokaiError ? 'That path is outside the folder.' : 'That could not be read.';
  }
}

async function changedFiles(root: string, changed: readonly string[]) {
  let all = '';
  for (const file of changed) {
    if (all.length >= changedChars) break;
    try {
      const content = await text(workspacePath([root], file).filename, changedChars - all.length);
      if (content !== undefined) all += `\n\n--- ${file} ---\n${content}`;
    } catch {
      // A file the change deletes, or a name that is not inside the folder.
    }
  }
  return all;
}

export async function nativeReview(model: NativeModel, folder: string, instructions: string, changed: readonly string[], signal: AbortSignal) {
  const readCheckout = await model.supportsTools(signal);
  const prompt = reviewPrompt(instructions, readCheckout) + (readCheckout ? '' : await changedFiles(folder, changed));
  const messages: Parameters<NativeModel['reply']>[0][number][] = [{ role: 'user', text: prompt }];
  let remaining = readCheckout ? calls : 0;
  for (let round = 0; round <= calls; round++) {
    signal.throwIfAborted();
    const offered = remaining > 0 ? tools : [];
    const response = await model.reply(messages, offered, { signal, emitText: () => {} });
    if (!response.calls?.length || !offered.length) return { answer: response.text, readCheckout };
    const made = response.calls.slice(0, remaining);
    remaining -= made.length;
    messages.push({ ...response, calls: made });
    for (const call of made) messages.push({ role: 'tool', call, text: (await answer(folder, call, signal)).slice(0, resultChars) });
  }
  throw new YokaiError('FORBIDDEN', 'The model reached its tool-call limit.');
}
