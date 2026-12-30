import { attachmentLimits } from '@yokai/workbench-contract';
import type { PrintedText } from '../../terminal';
import type { OutputAttachment } from './read-attachments';

export const countLines = (text: string) => text.split('\n').length;
export const lineCount = (lines: number) => `${lines} ${lines === 1 ? 'line' : 'lines'}`;

export function outputAttachment({ text, command, code }: PrintedText): OutputAttachment {
  return { kind: 'text', name: command?.slice(0, attachmentLimits.name) ?? 'Terminal output', text, terminal: { ...(command && { command }), ...(code !== undefined && { code }) } };
}

/** Words after those typed already, unless they are there. */
export function withWords(draft: string, words: string) {
  return draft.includes(words) ? draft : [draft.trimEnd(), words].filter(Boolean).join('\n\n');
}
