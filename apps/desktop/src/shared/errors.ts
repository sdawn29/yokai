import { z } from 'zod';

export const problemSchema = z.strictObject({
  code: z.enum([
    'INVALID_REQUEST', 'FORBIDDEN', 'INVALID_MANIFEST', 'DUPLICATE_ID', 'NOT_FOUND',
    'BUSY', 'CANCELLED', 'TIMEOUT', 'HOST_EXITED', 'PROTOCOL', 'EXTENSION_FAILED',
    'INVALID_INPUT', 'INVALID_OUTPUT', 'INTERNAL',
  ]),
  message: z.string().max(1024),
});

export type Problem = z.infer<typeof problemSchema>;
export type Result<T> = { ok: true; value: T } | { ok: false; error: Problem };

export class YokaiError extends Error {
  constructor(readonly code: Problem['code'], message: string) {
    super(message);
  }
}

export function problem(error: unknown, fallback: Problem): Problem {
  return error instanceof YokaiError
    ? { code: error.code, message: error.message.slice(0, 1024) }
    : fallback;
}
