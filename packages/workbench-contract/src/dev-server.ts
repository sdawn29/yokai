import { z } from 'zod';

const target = z.strictObject({ sessionId: z.uuid() });
export const devServerState = z.strictObject({
  status: z.enum(['stopped', 'starting', 'running', 'failed']),
  /** The first address of this computer that it printed. */
  url: z.string().max(2048).optional(),
  /** What it ended with, when it failed. */
  code: z.int().optional(),
});
export type DevServerState = z.infer<typeof devServerState>;

/** A project's dev server runs once for each folder, so threads that work in the same one share it. */
export const devServerActions = {
  readDevServer: { args: target, result: devServerState },
  /** The newest of what it printed, as plain text. */
  readDevServerOutput: { args: target, result: z.string().max(20_000) },
  /** Also starts one that is running again. */
  startDevServer: { args: target, result: z.null() },
  stopDevServer: { args: target, result: z.null() },
};
