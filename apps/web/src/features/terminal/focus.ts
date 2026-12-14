import type { WorkspaceTerminalTab } from '@yokai/workbench-contract';

let wanted = false;

/** Moves focus into a terminal, now if it is on screen and otherwise once it has opened. */
export function focusTerminal(slot: WorkspaceTerminalTab) {
  const input = document.querySelector<HTMLTextAreaElement>(`[data-terminal="${slot}"] textarea`);
  if (input) input.focus();
  wanted = !input;
}

export function takeFocusRequest() {
  const result = wanted;
  wanted = false;
  return result;
}
