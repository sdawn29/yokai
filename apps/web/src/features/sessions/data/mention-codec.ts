import { formatMention, splitMentions } from '@yokai/workbench-contract';
import type { SlashMenuField } from '@yokai/ui';

/** How a file chip in the message field is saved in the draft and sent. */
export const mentionCodec: SlashMenuField['codec'] = {
  format: (token) => formatMention(token.value),
  parse: (text) => splitMentions(text).map((part) => typeof part === 'string' ? part : { type: 'file', value: part.path, label: part.name }),
};
