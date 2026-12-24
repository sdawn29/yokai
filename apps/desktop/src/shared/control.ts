/** What the `yokai` command and the background service say to each other, one JSON value a line. */
import { z } from 'zod';

export const controlRequest = z.discriminatedUnion('op', [
  z.strictObject({ op: z.enum(['status', 'enable', 'disable', 'pair']) }),
  z.strictObject({ op: z.literal('remove'), id: z.uuid() }),
  z.strictObject({ op: z.literal('token'), id: z.string().min(1).max(256) }),
]);
export type ControlRequest = z.infer<typeof controlRequest>;
/** The answer to `ask`. */
export const controlAnswer = z.strictObject({ allow: z.boolean() });

/** The token itself, sent once the service has said where it will go. Empty leaves things as they are. */
export const controlSecret = z.strictObject({ token: z.string().max(4096) });

/** Calls `read` with each line, and ends the connection at one no request of ours could be. */
export function readLines(socket: import('node:net').Socket, read: (value: unknown) => void) {
  let buffered = '';
  socket.setEncoding('utf8');
  socket.on('data', (chunk: string) => {
    buffered += chunk;
    for (let end = buffered.indexOf('\n'); end >= 0; end = buffered.indexOf('\n')) {
      const line = buffered.slice(0, end);
      buffered = buffered.slice(end + 1);
      try { read(JSON.parse(line)); } catch { socket.destroy(); }
    }
    if (buffered.length > 1024 * 1024) socket.destroy();
  });
}

export const writeLine = (socket: import('node:net').Socket, value: unknown) => {
  if (!socket.destroyed) socket.write(JSON.stringify(value) + '\n');
};
