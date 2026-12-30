import { z } from 'zod';
import { projectId } from './projects';

export const openWorkLimits = { requests: 3 } as const;
const args = z.strictObject({ projectId, requestId: z.uuid() });

const openWork = z.strictObject({
  /** Files not committed, in every folder of the project. Absent when there are none. */
  changes: z.strictObject({
    files: z.int().min(1),
    added: z.int().min(0),
    removed: z.int().min(0),
    /** There are more than were read, or some could not be, so these are not totals. */
    partial: z.literal(true).optional(),
  }).optional(),
  /** The dev server of the project's own folder ended by itself. */
  serverFailed: z.boolean(),
});
export type OpenWork = z.infer<typeof openWork>;

const failedRequest = z.strictObject({
  number: z.int().min(1),
  /** The number as its host writes it, such as `#42` or `!42`. */
  label: z.string().min(1).max(32),
  noun: z.string().min(1).max(32),
  title: z.string().max(1024),
  /** How its checks went, in the host's words. */
  state: z.string().min(1).max(256),
});
export type FailedRequest = z.infer<typeof failedRequest>;

/** What a project was left with, for the page of a new thread. */
export const openWorkActions = {
  readOpenWork: { args, result: openWork },
  /** The person's own open requests whose checks failed. Empty where the host cannot be read. Slower, as it asks the host. */
  readFailedRequests: { args, result: z.array(failedRequest).max(openWorkLimits.requests) },
};
