/** The socket the `yokai` command talks to. Only the headless service opens it; the desktop app has its own window. */
import { chmod, mkdir, rm } from 'node:fs/promises';
import net from 'node:net';
import path from 'node:path';
import { problem, YokaiError } from '@yokai/workbench-contract';
import { controlAnswer, controlRequest, controlSecret, readLines, writeLine } from '../../shared/control';
import type { RemoteAccess } from './access';

/** Where an MCP server's token would go, and how to keep it. */
export type TokenTarget = (id: string) => { endpoint: string; save(token: string): Promise<void> };

export async function serveControl(socketPath: string, remote: RemoteAccess, tokenTarget?: TokenTarget) {
  const folder = path.dirname(socketPath);
  await mkdir(folder, { recursive: true, mode: 0o700 });
  await chmod(folder, 0o700);
  // Left by a crash. The profile lock says nobody else is listening on it.
  await rm(socketPath, { force: true });
  const server = net.createServer((connection) => {
    let answer: ((allow: boolean) => void) | undefined;
    let pairing = false;
    let asked = false;
    let target: ReturnType<TokenTarget> | undefined;
    connection.on('error', () => {});
    connection.on('close', () => {
      if (pairing && !asked) remote.cancelPairing();
      answer?.(false);
    });
    async function act(value: unknown) {
      const secret = controlSecret.safeParse(value);
      if (secret.success) {
        const saving = target;
        target = undefined;
        if (saving && secret.data.token) await saving.save(secret.data.token);
        writeLine(connection, { saved: Boolean(saving && secret.data.token) });
        return void connection.end();
      }
      const reply = controlAnswer.safeParse(value);
      if (reply.success) return answer?.(reply.data.allow);
      const parsed = controlRequest.safeParse(value);
      if (!parsed.success) throw new YokaiError('INVALID_REQUEST', 'Invalid request');
      const request = parsed.data;
      if (request.op === 'token') {
        if (!tokenTarget) throw new YokaiError('FORBIDDEN', 'Yokai cannot keep tokens here.');
        target = tokenTarget(request.id);
        return writeLine(connection, { endpoint: target.endpoint });
      }
      if (request.op === 'enable') await remote.setEnabled(true);
      if (request.op === 'disable') await remote.setEnabled(false);
      if (request.op === 'remove') remote.removeDevice(request.id);
      if (request.op !== 'pair') return writeLine(connection, { status: remote.status() });
      pairing = true;
      writeLine(connection, { code: await remote.startPairing((name) => new Promise((resolve) => {
        asked = true;
        answer = (allow) => {
          answer = undefined;
          resolve(allow);
          // After the device is saved, which follows the answer.
          setImmediate(() => { writeLine(connection, { paired: allow }); connection.end(); });
        };
        writeLine(connection, { ask: name });
      })) });
    }
    readLines(connection, (value) => {
      void act(value).catch((error: unknown) => writeLine(connection, { error: problem(error, { code: 'INTERNAL', message: 'Yokai could not do that' }).message }));
    });
  });
  await new Promise<void>((resolve, reject) => {
    server.once('error', reject);
    server.listen(socketPath, resolve);
  });
  await chmod(socketPath, 0o600);
  return () => {
    server.close();
    void rm(socketPath, { force: true });
  };
}
