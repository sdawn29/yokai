import type { Json } from '@yokai/sdk';
import type { ExtensionSummary, Workbench } from '@yokai/workbench-contract';
import { problem, YokaiError } from '@yokai/workbench-contract';
import { commandResult, viewContent } from '../shared/validation';
import { verifyEntry } from './discovery';
import type { Candidate } from './discovery';
import { Supervisor } from './supervisor';
import type { Transport } from './supervisor';

interface ExtensionRecord {
  candidate: Candidate;
  status: ExtensionSummary['status'];
  error?: ExtensionSummary['error'];
  logs: string[];
  host?: Supervisor;
  activation?: Promise<Supervisor>;
  stopping?: Promise<void>;
}

function isAvailable(record: ExtensionRecord) {
  return record.status === 'ready' || record.status === 'activating' || record.status === 'active';
}

export class ExtensionManager {
  private readonly records = new Map<string, ExtensionRecord>();
  private revision = 0;

  constructor(
    private readonly spawn: (candidate: Candidate) => Transport,
    private readonly changed: () => void = () => {},
  ) {}

  installTrusted(candidate: Candidate) {
    const { id } = candidate.manifest;
    if (this.records.has(id)) throw new YokaiError('DUPLICATE_ID', `${id} is already installed`);
    if (this.records.size >= 24) throw new YokaiError('BUSY', 'The local extension limit has been reached');
    this.records.set(id, { candidate, status: 'ready', logs: [] });
    this.publish();
  }

  snapshot(): Workbench {
    const installed = [...this.records.values()];
    const available = installed.filter(isAvailable).map(({ candidate }) => candidate.manifest.contributes);
    return {
      revision: this.revision,
      extensions: installed.map(({ candidate: { manifest }, status, error, logs }) => ({
        id: manifest.id, name: manifest.name, version: manifest.version, status, error, logs: [...logs],
      })),
      commands: available.flatMap((contributions) => contributions.commands),
      views: available.flatMap((contributions) => contributions.views),
      tools: available.flatMap((contributions) => contributions.tools.map(
        ({ id, title, description, inputSchema, sideEffects }) => ({ id, title, description, inputSchema, sideEffects }),
      )),
    };
  }

  async setEnabled(id: string, enabled: boolean) {
    const record = this.records.get(id);
    if (!record) throw new YokaiError('NOT_FOUND', 'Extension is not installed');
    if (enabled) {
      if (record.stopping || (record.status === 'failed' && record.activation)) {
        throw new YokaiError('BUSY', 'Extension is stopping');
      }
      if (!isAvailable(record)) {
        record.error = undefined;
        record.status = 'ready';
        this.publish();
      }
    } else if (record.status !== 'disabled') {
      record.stopping ??= this.disable(record).finally(() => { record.stopping = undefined; });
      await record.stopping;
    }
  }

  private async disable(record: ExtensionRecord) {
    record.status = 'stopping';
    this.publish();
    // An activation may still be checking the entry. Its state guard prevents a new spawn.
    await record.host?.stop();
    await record.activation?.catch(() => undefined);
    record.host = undefined;
    record.status = 'disabled';
    this.publish();
  }

  async shutdown() {
    await Promise.allSettled([...this.records.keys()].map((id) => this.setEnabled(id, false)));
  }

  async command(id: string, signal?: AbortSignal) {
    const host = await this.findHost('commands', id, signal);
    const output = commandResult.safeParse(await host.call({ op: 'command', contribution: id }, signal));
    if (!output.success) throw new YokaiError('INVALID_OUTPUT', 'Invalid command result');
    return output.data;
  }

  async view(id: string, signal?: AbortSignal) {
    const host = await this.findHost('views', id, signal);
    const output = viewContent.safeParse(await host.call({ op: 'view', contribution: id }, signal));
    if (!output.success) throw new YokaiError('INVALID_OUTPUT', 'Invalid view result');
    return output.data;
  }

  async tool(id: string, input: Json, signal?: AbortSignal) {
    const host = await this.findHost('tools', id, signal);
    return host.call({ op: 'tool', contribution: id, input }, signal);
  }

  private async findHost(kind: 'commands' | 'views' | 'tools', id: string, signal?: AbortSignal) {
    if (signal?.aborted) throw new YokaiError('CANCELLED', 'Operation cancelled');
    const owner = id.split('.').slice(0, 2).join('.');
    const record = this.records.get(owner);
    if (!record || !isAvailable(record) || !record.candidate.manifest.contributes[kind].some((item) => item.id === id)) {
      throw new YokaiError('NOT_FOUND', 'Contribution is unavailable');
    }
    if (record.status === 'active' && record.host) return record.host;
    if (!record.activation) {
      record.status = 'activating';
      record.activation = this.activate(record).finally(() => { record.activation = undefined; });
      this.publish();
    }

    // One caller can cancel its wait without cancelling activation shared by other callers.
    const activation = record.activation;
    if (!signal) return activation;
    return new Promise<Supervisor>((resolve, reject) => {
      const cancel = () => reject(new YokaiError('CANCELLED', 'Operation cancelled'));
      signal.addEventListener('abort', cancel, { once: true });
      void activation.then(resolve, reject).finally(() => signal.removeEventListener('abort', cancel));
    });
  }

  private async activate(record: ExtensionRecord) {
    let host: Supervisor | undefined;
    try {
      await verifyEntry(record.candidate);
      if (record.status !== 'activating') throw new YokaiError('CANCELLED', 'Extension disabled');
      host = new Supervisor(this.spawn(record.candidate), (error) => {
        record.host = undefined;
        this.fail(record, error);
      }, (message) => {
        if (record.logs.length >= 12) record.logs.shift();
        record.logs.push(message.slice(0, 512));
        this.publish();
      });
      record.host = host;
      const { entry, manifest } = record.candidate;
      await host.call({ op: 'activate', entry, manifest });
      if (record.status !== 'activating') throw new YokaiError('CANCELLED', 'Extension disabled');
      record.status = 'active';
      this.publish();
      return host;
    } catch (error) {
      // Keep activation pending until the failed process has been asked to stop.
      await host?.stop();
      record.host = undefined;
      if (record.status === 'activating') this.fail(record, error);
      throw error;
    }
  }

  private fail(record: ExtensionRecord, error: unknown) {
    record.status = 'failed';
    record.error = problem(error, { code: 'EXTENSION_FAILED', message: 'Extension could not activate' });
    this.publish();
  }

  private publish() {
    this.revision += 1;
    this.changed();
  }
}
