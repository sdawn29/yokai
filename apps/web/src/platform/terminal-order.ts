import { terminalLimits } from '@yokai/workbench-contract';

type Send = (action: string, args: unknown) => Promise<unknown>;
interface Target { sessionId: string; slot: string }

/** What a paired device sends to a terminal goes one request at a time, as requests on their own can overtake each other. */
export function inTerminalOrder(send: Send): Send {
  const asked = new Map<string, Promise<unknown>>();
  const typed = new Map<string, { data: string; sent: Promise<unknown> }>();

  function inTurn(terminal: string, ask: () => Promise<unknown>) {
    const next = (asked.get(terminal) ?? Promise.resolve()).then(ask, ask);
    asked.set(terminal, next);
    const done = () => { if (asked.get(terminal) === next) asked.delete(terminal); };
    void next.then(done, done);
    return next;
  }

  return (action, args) => {
    if (action !== 'writeTerminal' && action !== 'resizeTerminal' && action !== 'clearTerminal' && action !== 'closeTerminal') return send(action, args);
    const { sessionId, slot } = args as Target;
    const terminal = `${sessionId}:${slot}`;
    if (action !== 'writeTerminal') {
      // Keys typed after this wait behind it.
      typed.delete(terminal);
      return inTurn(terminal, () => send(action, args));
    }
    const { data } = args as { data: string };
    // Keys typed while a request is on its way go together in the next, so a slow connection does not fall behind.
    const waiting = typed.get(terminal);
    if (waiting && waiting.data.length + data.length <= terminalLimits.input) {
      waiting.data += data;
      return waiting.sent;
    }
    const batch: { data: string; sent: Promise<unknown> } = { data, sent: Promise.resolve() };
    typed.set(terminal, batch);
    batch.sent = inTurn(terminal, () => {
      if (typed.get(terminal) === batch) typed.delete(terminal);
      return send(action, { ...args as Target, data: batch.data });
    });
    return batch.sent;
  };
}
