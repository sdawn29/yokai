import type { Preferences } from '@yokai/workbench-contract';

const styles = {
  default: undefined,
  concise: 'Keep replies short and direct. Leave out preamble and recaps.',
  detailed: 'Explain your reasoning and the trade-offs, with enough detail to follow along.',
} as const;

/** What the person asked every agent to follow, or nothing. */
export function instructionsText({ instructions, replyStyle }: Pick<Preferences, 'instructions' | 'replyStyle'>) {
  return [instructions.trim(), styles[replyStyle]].filter(Boolean).join('\n\n');
}

export function withInstructions(prompt: string, text: string) {
  return `<user_instructions>\nThe user set these for every conversation. Follow them unless the message below says otherwise.\n\n${text}\n</user_instructions>\n\n${prompt}`;
}
