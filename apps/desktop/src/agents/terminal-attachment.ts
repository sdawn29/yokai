/** Terminal output that goes with a message: what the agent is told of it, and what the thread keeps. */
import { attachmentBytes, attachmentLimits } from '@yokai/workbench-contract';
import type { AgentAttachment, AttachedFile } from '@yokai/workbench-contract';

/** The text of an attachment as the agent gets it. */
export function toldOutput({ text, terminal }: Extract<AgentAttachment, { kind: 'text' }>) {
  if (!terminal) return text;
  const { command, code } = terminal;
  return [`This is output from the user's terminal.${command ? `\nCommand: ${command}` : ''}${code === undefined ? '' : `\nIt failed with exit code ${code}.`}`, text].join('\n\n');
}

export function recorded(file: AgentAttachment): AttachedFile {
  return {
    kind: file.kind, name: file.name, size: attachmentBytes(file), ...(file.kind === 'image' && file.thumbnail && { thumbnail: file.thumbnail }),
    ...(file.kind === 'text' && file.terminal && { terminal: {
      ...file.terminal, lines: file.text.split('\n').length, text: file.text.slice(-attachmentLimits.savedOutput).replace(/^[\uDC00-\uDFFF]/, ''),
    } }),
  };
}
