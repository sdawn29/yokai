import { agentActivityLimits } from '@yokai/workbench-contract';

/** Keeps the end of long output, where a command reports how it went. */
export function outputTail(text: string) {
  const limit = agentActivityLimits.toolDetails;
  return text.length > limit ? `…\n${text.slice(2 - limit)}` : text;
}
