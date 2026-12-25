/** One live connection to a paired Mac: its threads as it shows them, and the operations asked of it. */
import { randomUUID } from 'node:crypto';
import { setTimeout as delay } from 'node:timers/promises';
import { z } from 'zod';
import { actionSchemas, agentUpdateSchema, applyAgentUpdate, problemSchema, terminalOutputSchema, YokaiError } from '@yokai/workbench-contract';
import type { Actions, AgentView, Confirmation, TerminalOutput, ViewMachine } from '@yokai/workbench-contract';
import { agentChanged, terminalOutput } from '@yokai/workbench-contract/channels';
import { hostSchemas } from '../../shared/service-messages';
import { ask, CertificateMismatch, open, readText } from './machine-client';
import type { Peer } from './machine-client';

const answerBytes = 64 * 1024 * 1024;
/** The other Mac sends something at least every 15 seconds. */
const silentMs = 40_000;
/** How long a lost connection counts as reconnecting. */
const patienceMs = 30_000;
/** A clone takes this long at most. */
const slowMs = 11 * 60_000;

const reply = z.discriminatedUnion('ok', [z.object({ ok: z.literal(true), value: z.unknown() }), z.object({ ok: z.literal(false), error: problemSchema })]);
const message = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('event'), channel: z.string(), payload: z.unknown() }),
  z.object({ kind: z.literal('ask'), id: z.uuid(), method: z.string(), args: z.unknown() }),
]);

export class MachineLink {
  state: ViewMachine['state'] = 'connecting';
  view?: AgentView;
  #client = randomUUID();
  #stop = new AbortController();

  constructor(private readonly peer: Peer, private readonly token: string, private readonly options: {
    changed(): void;
    /** What a terminal on the other Mac printed. */
    output?(event: TerminalOutput): void;
    /** A question the other Mac asks of whoever uses it. */
    confirm(question: Confirmation): Promise<boolean>;
    retryMs?: number;
  }) {
    void this.#run();
  }

  close() {
    this.#stop.abort();
  }

  #set(state: ViewMachine['state']) {
    if (this.state === state) return;
    this.state = state;
    this.options.changed();
  }

  async #post(path: '/rpc' | '/answer', body: object, waitMs: number) {
    const answer = await ask(this.peer, `${path}?client=${this.#client}`, { token: this.token, body, limit: answerBytes, waitMs, signal: this.#stop.signal });
    if (answer.status !== 200) throw new Error(`Refused with ${answer.status}`);
    return JSON.parse(answer.body) as unknown;
  }

  async call<K extends keyof Actions>(action: K, args: Actions[K]['args']): Promise<Actions[K]['result']> {
    const unreachable = () => new YokaiError('FORBIDDEN', 'That Mac could not be reached.');
    if (this.state !== 'connected') throw unreachable();
    const parsed = reply.safeParse(await this.#post('/rpc', { action, args }, slowMs).catch(() => { throw unreachable(); }));
    if (!parsed.success) throw new YokaiError('PROTOCOL', 'That Mac sent an answer Yokai could not read.');
    if (!parsed.data.ok) throw new YokaiError(parsed.data.error.code, parsed.data.error.message);
    const result = actionSchemas[action].result.safeParse(parsed.data.value);
    if (!result.success) throw new YokaiError('PROTOCOL', 'That Mac sent an answer Yokai could not read. Update Yokai on both.');
    return result.data as Actions[K]['result'];
  }

  /** Reads everything again. */
  async refresh() {
    const answer = reply.parse(await this.#post('/rpc', { action: 'agentSnapshot' }, slowMs));
    if (!answer.ok) throw new Error(answer.error.message);
    this.view = actionSchemas.agentSnapshot.result.parse(answer.value);
    this.options.changed();
  }

  async #receive(line: string) {
    const parsed = message.safeParse(JSON.parse(line));
    if (!parsed.success) return;
    const said = parsed.data;
    if (said.kind === 'ask') {
      // Only a question to answer. Nothing else the other Mac says acts on this one.
      const question = said.method === 'confirm' ? hostSchemas.confirm.args.safeParse([said.args]) : undefined;
      void (question?.success ? this.options.confirm(question.data[0]) : Promise.resolve(undefined))
        .then((value) => this.#post('/answer', { id: said.id, value }, silentMs)).catch(() => {});
    } else if (said.channel === terminalOutput) {
      const output = terminalOutputSchema.safeParse(said.payload);
      if (output.success) this.options.output?.(output.data);
    } else if (said.channel === agentChanged) {
      const update = agentUpdateSchema.parse(said.payload);
      if (this.view && update.revision <= this.view.revision) return;
      const next = this.view && applyAgentUpdate(this.view, update);
      if (!next) return this.refresh();
      this.view = next;
      this.options.changed();
    }
  }

  async #listen() {
    const response = await open(this.peer, `/events?client=${this.#client}`, { token: this.token, signal: this.#stop.signal });
    if (response.statusCode === 401) {
      response.destroy();
      return 'removed' as const;
    }
    if (response.statusCode !== 200) {
      await readText(response, 4096);
      throw new Error('Refused');
    }
    const silent = setTimeout(() => response.destroy(), silentMs);
    try {
      await this.refresh();
      this.#set('connected');
      let buffered = '';
      response.setEncoding('utf8');
      for await (const chunk of response as AsyncIterable<string>) {
        silent.refresh();
        buffered += chunk;
        for (let end = buffered.indexOf('\n'); end >= 0; end = buffered.indexOf('\n')) {
          const line = buffered.slice(0, end);
          buffered = buffered.slice(end + 1);
          if (line.startsWith('data: ')) await this.#receive(line.slice(6));
        }
        if (buffered.length > answerBytes) break;
      }
    } finally {
      clearTimeout(silent);
      response.destroy();
    }
    return 'lost' as const;
  }

  async #run() {
    const base = this.options.retryMs ?? 1_000;
    let wait = base;
    let lostAt: number | undefined;
    while (!this.#stop.signal.aborted) {
      try {
        const ended = await this.#listen();
        if (ended === 'removed') { this.#set('removed'); wait = base * 30; }
      } catch (error) {
        if (error instanceof CertificateMismatch) { this.#set('changed'); wait = base * 30; }
      }
      if (this.#stop.signal.aborted) return;
      if (this.state === 'connected') { lostAt = Date.now(); wait = base; this.#set('reconnecting'); }
      else if (this.state === 'connecting' || this.state === 'reconnecting' && Date.now() - (lostAt ?? 0) >= patienceMs) this.#set('offline');
      await delay(wait, undefined, { signal: this.#stop.signal }).catch(() => {});
      wait = Math.min(wait * 2, base * 10);
    }
  }
}
