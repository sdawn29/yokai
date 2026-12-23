import type { Json } from '@yokai/sdk';
import { desktopLimits } from '../config/constants';
import type { Confirmation, ExtensionSummary, ViewActionRequest, Workbench } from '@yokai/workbench-contract';
import { problem, YokaiError } from '@yokai/workbench-contract';
import { commandResult, fitsJsonBudget, viewActionResult, viewContent } from '../shared/validation';
import { Screens } from './screens';
import { verifyEntry } from './discovery';
import type { Candidate } from './discovery';
import { Supervisor } from './supervisor';
import type { Transport } from './supervisor';
import type { CredentialBroker, CredentialScope } from './credential-broker';
import type { Reviews } from '../agents/review-run';
import type { AgentsRequest } from '../shared/rpc';

interface ExtensionRecord {
  candidate: Candidate;
  status: ExtensionSummary['status'];
  error?: ExtensionSummary['error'];
  logs: string[];
  host?: Supervisor;
  activation?: Promise<Supervisor>;
  stopping?: Promise<void>;
  /** The project folders its views have been given, which are all it can ask to have reviewed. */
  folders: Set<string>;
}

function isAvailable(record: ExtensionRecord) {
  return record.status === 'ready' || record.status === 'activating' || record.status === 'active';
}

export const countContributions = ({ contributes: { commands, views, tools } }: Candidate['manifest']) =>
  ({ commands: commands.length, views: views.length, tools: tools.length });

function ownerId(contribution: string) {
  return contribution.split('.').slice(0, 2).join('.');
}

export class ExtensionManager {
  private readonly records = new Map<string, ExtensionRecord>();
  private revision = 0;
  private readonly screens = new Screens();
  private readonly refreshes = new Map<string, { timer: NodeJS.Timeout; again: boolean }>();

  constructor(
    private readonly spawn: (candidate: Candidate) => Transport | Promise<Transport>,
    private readonly changed: () => void = () => {},
    private readonly credentials?: CredentialBroker,
    private readonly viewChanged: (id: string) => void = () => {},
    private readonly reviews?: Reviews,
  ) {}

  installTrusted(candidate: Candidate) {
    const { id } = candidate.manifest;
    if (this.records.has(id)) throw new YokaiError('DUPLICATE_ID', `${id} is already installed`);
    if (this.records.size >= 24) throw new YokaiError('BUSY', 'The local extension limit has been reached');
    this.records.set(id, { candidate, status: 'ready', logs: [], folders: new Set() });
    this.publish();
  }

  snapshot(): Workbench {
    const installed = [...this.records.values()];
    const available = installed.filter(isAvailable).map(({ candidate }) => candidate.manifest);
    return {
      revision: this.revision,
      extensions: installed.map(({ candidate: { manifest }, status, error, logs }) => ({
        id: manifest.id, name: manifest.name, version: manifest.version, status, error, logs: [...logs],
        description: manifest.description, icon: manifest.icon, adds: countContributions(manifest),
        ...(manifest.credential && { credentialEndpoint: manifest.credential.endpoint }),
      })),
      commands: available.flatMap(({ contributes }) => contributes.commands),
      views: available.flatMap(({ contributes }) => contributes.views),
      tools: available.flatMap(({ contributes, credential }) => contributes.tools.map(
        ({ id, title, description, inputSchema, sideEffects, resultText }) => ({
          id, title, description, inputSchema, sideEffects,
          ...(resultText && { resultText }),
          ...(credential && 'tool' in credential && credential.tool === id && { credentialRead: true as const }),
        }),
      )),
    };
  }

  credentialScope(id: string): CredentialScope {
    const candidate = this.records.get(id)?.candidate;
    const credential = candidate?.manifest.credential;
    if (!candidate || !credential) throw new YokaiError('NOT_FOUND', 'This extension has no credential endpoint.');
    return { extensionId: id, root: candidate.root, ...credential };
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

  async remove(id: string) {
    await this.setEnabled(id, false);
    this.records.delete(id);
    this.publish();
  }

  private async disable(record: ExtensionRecord) {
    record.status = 'stopping';
    this.publish();
    // An activation may still be checking the entry. Its state guard prevents a new spawn.
    await record.host?.stop();
    await record.activation?.catch(() => undefined);
    record.host = undefined;
    record.status = 'disabled';
    this.forget(record);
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

  async view(id: string, { folder, signal }: { folder?: string; signal?: AbortSignal } = {}) {
    const host = await this.findHost('views', id, signal);
    if (folder) this.records.get(ownerId(id))?.folders.add(folder);
    const output = viewContent.safeParse(await host.call(
      { op: 'view', contribution: id, ...(folder && { folder }) }, signal, desktopLimits.viewCallMs));
    if (!output.success) throw new YokaiError('INVALID_OUTPUT', 'Invalid view result');
    return { ...output.data, revision: this.screens.store(id, 'view', output.data.blocks) };
  }

  async action(id: string, request: ViewActionRequest, { folder, signal, confirm }: {
    folder?: string; signal?: AbortSignal; confirm(confirmation: Confirmation): Promise<boolean>;
  }) {
    const host = await this.findHost('views', id, signal);
    const { input, confirmation } = this.screens.resolve(id, request);
    // The host stops on a message over its limit, so refuse here, leaving room for the envelope.
    if (!fitsJsonBudget(input, 126_976)) throw new YokaiError('INVALID_REQUEST', 'This is too much to send at once.');
    if (confirmation && !await confirm(confirmation)) return {};
    signal?.throwIfAborted();
    if (folder) this.records.get(ownerId(id))?.folders.add(folder);
    const output = viewActionResult.safeParse(await host.call(
      { op: 'action', contribution: id, ...(folder && { folder }), input }, signal, desktopLimits.viewCallMs));
    if (!output.success) throw new YokaiError('INVALID_OUTPUT', 'Invalid view action result');
    const { dialog, ...result } = output.data;
    if (result.close) this.screens.closeDialog(id);
    return { ...result, ...(dialog && { dialog: { ...dialog, revision: this.screens.store(id, 'dialog', dialog.blocks) } }) };
  }

  /** At once, then at most every 250 ms, so a render that asks for another cannot spin. */
  private refresh(id: string) {
    const waiting = this.refreshes.get(id);
    if (waiting) {
      waiting.again = true;
      return;
    }
    this.viewChanged(id);
    const entry = { again: false, timer: setTimeout(() => {
      this.refreshes.delete(id);
      if (entry.again) this.refresh(id);
    }, 250) };
    this.refreshes.set(id, entry);
  }

  private forget(record: ExtensionRecord) {
    const prefix = record.candidate.manifest.id + '.';
    this.screens.drop(record.candidate.manifest.id);
    for (const [id, { timer }] of this.refreshes) {
      if (!id.startsWith(prefix)) continue;
      clearTimeout(timer);
      this.refreshes.delete(id);
    }
  }

  async tool(id: string, input: Json, signal?: AbortSignal, source: 'agent' | 'workbench' = 'agent') {
    const manifest = this.records.get(ownerId(id))?.candidate.manifest;
    const tool = manifest?.contributes.tools.find((item) => item.id === id);
    const credential = manifest?.credential;
    const authenticated = source === 'workbench' && tool?.sideEffects === 'read' &&
      credential && 'tool' in credential && credential.tool === id;
    if (tool?.sideEffects === 'read' && !authenticated) {
      throw new YokaiError('FORBIDDEN', 'This read tool requires a workbench invocation and a credential grant.');
    }
    const host = await this.findHost('tools', id, signal);
    return host.call({ op: 'tool', contribution: id, input }, signal,
      authenticated ? desktopLimits.credentialToolMs : undefined, Boolean(authenticated));
  }

  private async findHost(kind: 'commands' | 'views' | 'tools', id: string, signal?: AbortSignal) {
    if (signal?.aborted) throw new YokaiError('CANCELLED', 'Operation cancelled');
    const record = this.records.get(ownerId(id));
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
      const transport = await this.spawn(record.candidate);
      if (record.status !== 'activating') {
        transport.kill();
        throw new YokaiError('CANCELLED', 'Extension disabled');
      }
      host = new Supervisor(transport, (error) => {
        record.host = undefined;
        this.fail(record, error);
      }, (message) => {
        if (record.logs.length >= 12) record.logs.shift();
        record.logs.push(message.slice(0, 512));
        this.publish();
      }, async (contribution, input, format, signal) => {
        const scope = this.credentialScope(record.candidate.manifest.id);
        const granted = 'command' in scope ? scope.command : scope.tool;
        if (granted !== contribution || !this.credentials || record.status !== 'active') {
          throw new YokaiError('FORBIDDEN', 'This contribution has no credential grant.');
        }
        return this.credentials.get(scope, signal, format, input);
      }, (view) => {
        if (ownerId(view) === record.candidate.manifest.id) this.refresh(view);
      }, (request, signal) => this.agents(record, request, signal));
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

  private async agents(record: ExtensionRecord, request: AgentsRequest, signal: AbortSignal): Promise<Json> {
    const { manifest } = record.candidate;
    const declared = { list: manifest.reviews || manifest.writes, review: manifest.reviews, write: manifest.writes }[request.op];
    if (!declared || !this.reviews || record.status !== 'active') {
      throw new YokaiError('FORBIDDEN', 'This extension may not ask your agents for this.');
    }
    if (request.op === 'list') return await this.reviews.list() as unknown as Json;
    if (request.op === 'write') return this.reviews.write(request.input.instructions, signal);
    if (!record.folders.has(request.input.folder)) {
      throw new YokaiError('FORBIDDEN', 'A review is only for a project this extension is showing.');
    }
    const result = await this.reviews.review(manifest.name, request.input, signal);
    // The host stops on a message over its limit.
    while (result.findings.length && !fitsJsonBudget(result, 110_000)) result.findings.pop();
    return result as unknown as Json;
  }

  private fail(record: ExtensionRecord, error: unknown) {
    record.status = 'failed';
    this.forget(record);
    record.error = problem(error, { code: 'EXTENSION_FAILED', message: 'Extension could not activate' });
    this.publish();
  }

  private publish() {
    this.revision += 1;
    this.changed();
  }
}
