import { z } from 'zod';

export const workspaceTerminalTabs = ['terminal', 'terminal-2', 'terminal-3', 'terminal-4'] as const;
export type WorkspaceTerminalTab = typeof workspaceTerminalTabs[number];
export function isTerminalTab(value: unknown): value is WorkspaceTerminalTab {
  return (workspaceTerminalTabs as readonly unknown[]).includes(value);
}

export const terminalLimits = {
  /** Characters of recent output kept so a tab can redraw. */
  scrollback: 256 * 1024,
  /** Characters one keystroke or paste message may carry. */
  input: 16 * 1024,
  maxColumns: 1000,
  maxRows: 500,
} as const;

/** The escape sequence, `OSC 6973`, in which Yokai's shell hook reports: `C;<command>` as one starts, `D;<code>` before each prompt. */
export const shellReport = 6973;

/** The tab with what the dev server prints. It is a terminal whose program Yokai starts and ends. */
export const devServerTab = 'server';
const slot = z.enum([...workspaceTerminalTabs, devServerTab]);
export type TerminalSlot = z.infer<typeof slot>;

const target = { sessionId: z.uuid(), slot };
const size = {
  cols: z.number().int().min(2).max(terminalLimits.maxColumns),
  rows: z.number().int().min(1).max(terminalLimits.maxRows),
};
const sequence = z.number().int().nonnegative();
const exit = z.strictObject({ code: z.number().int() });

export const terminalActions = {
  openTerminal: {
    args: z.strictObject({ ...target, ...size, restart: z.boolean().optional() }),
    result: z.strictObject({ data: z.string(), sequence, exit: exit.optional() }),
  },
  writeTerminal: { args: z.strictObject({ ...target, data: z.string().min(1).max(terminalLimits.input) }), result: z.null() },
  resizeTerminal: { args: z.strictObject({ ...target, ...size }), result: z.null() },
  /** Empties the screen and what is kept of it. A shell at its prompt draws that again. */
  clearTerminal: { args: z.strictObject(target), result: z.null() },
  /** Without `force`, a shell with a program running in it is left alone and reported as busy. */
  closeTerminal: {
    args: z.strictObject({ ...target, force: z.boolean().optional() }),
    result: z.strictObject({ busy: z.literal(true).optional() }),
  },
};

export const terminalOutputSchema = z.strictObject({
  ...target,
  sequence,
  data: z.string().optional(),
  exit: exit.optional(),
});
export type TerminalOutput = z.infer<typeof terminalOutputSchema>;
