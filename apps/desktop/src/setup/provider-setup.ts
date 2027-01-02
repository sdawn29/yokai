import { spawn } from 'node:child_process';
import { realpathSync } from 'node:fs';
import { userInfo } from 'node:os';
import path from 'node:path';
import semver from 'semver';
import { z } from 'zod';
import { agentProviderNames, externalAgentProvider, nativeAgentProvider, problem, YokaiError } from '@yokai/workbench-contract';
import type { ExternalAgentProvider, NativeAgentProvider, ProviderId, ProviderSetupState, ProviderUpdates, SetupJobKind, SetupSnapshot } from '@yokai/workbench-contract';
import { findAgentExecutable } from '../agents/executable';
import { localModelHttp } from '../agents/local-model-http';
import { acpLimits, externalProviderConfig, setupConfig } from '../config/constants';

interface Agent {
  /** The executable Yokai is configured to run. */
  path: string;
  enabled: boolean;
  available: boolean;
  /** A file the person chose, which Yokai runs but does not update. */
  custom: boolean;
}

interface Options {
  home: string;
  env: NodeJS.ProcessEnv;
  /** Where programs are looked for, when that is more than `env` has. */
  path?(): Promise<string>;
  fallbackDirectories?: readonly string[];
  agents(): Record<ExternalAgentProvider, Agent>;
  /** Where local model servers listen, or nothing while Yokai does not offer them. */
  ports(): Record<NativeAgentProvider, number> | undefined;
  /** Reads what a vendor publishes about its newest version. */
  fetchText?(url: string, signal: AbortSignal): Promise<string>;
  /** Something was installed, downloaded or updated. */
  onChanged(provider: ProviderId, kind: SetupJobKind): Promise<void>;
}

interface Job {
  provider: ProviderId;
  kind: SetupJobKind;
  percent?: number;
  queued: ExternalAgentProvider[];
  controller: AbortController;
  done: Promise<void>;
}

/** What an installed agent says about itself. */
interface Report {
  path: string;
  at: number;
  version?: string;
  signIn: 'in' | 'out' | 'unknown';
}

const localModels = z.object({ models: z.array(z.object({ name: z.string() })) });
const pullEvent = z.object({
  status: z.string().optional(),
  error: z.string().optional(),
  total: z.number().positive().optional(),
  completed: z.number().nonnegative().optional(),
});
const claudeStatus = z.object({ loggedIn: z.boolean() });
const cursorStatus = z.object({ isAuthenticated: z.boolean() });
const codexRelease = z.object({ tag_name: z.string() });

const versionPattern = /\d+\.\d+\.\d+(?:-[\w.]+)?/;
const cursorRelease = /downloads\.cursor\.com\/lab\/(\d{4}\.\d{2}\.\d{2}-[0-9a-f]+)\//;

function json(text: string): unknown {
  try {
    return JSON.parse(text) as unknown;
  } catch {
    return undefined;
  }
}

/** Only answers these exact shapes. Account details in the output are dropped here. */
function readSignIn(provider: ExternalAgentProvider, code: number | null, output: string): Report['signIn'] {
  if (provider === 'claude' || provider === 'cursor') {
    const value = json(output);
    const signedIn = provider === 'claude' ? claudeStatus.safeParse(value).data?.loggedIn
      : cursorStatus.safeParse(value).data?.isAuthenticated;
    return signedIn === undefined ? 'unknown' : signedIn ? 'in' : 'out';
  }
  if (provider === 'codex') return code === 0 ? 'in' : /not logged in/i.test(output) ? 'out' : 'unknown';
  return /you are not authenticated/i.test(output) ? 'out' : /you are logged in/i.test(output) ? 'in' : 'unknown';
}

function readLatest(provider: ExternalAgentProvider, text: string) {
  if (provider === 'cursor') return cursorRelease.exec(text)?.[1];
  const value = provider === 'codex' ? codexRelease.safeParse(json(text)).data?.tag_name.replace(/^rust-v/, '') : text.trim();
  return value && semver.valid(value) ? value : undefined;
}

export function isNewer(provider: ExternalAgentProvider, latest: string, installed: string) {
  // Cursor names a release by its date and a commit.
  if (provider === 'cursor') return latest !== installed && latest.slice(0, 10) >= installed.slice(0, 10);
  return Boolean(semver.valid(latest) && semver.valid(installed)) && semver.gt(latest, installed);
}

async function fetchVendorText(url: string, signal: AbortSignal) {
  const response = await fetch(url, { signal });
  if (!response.ok || !response.body) throw new YokaiError('NOT_FOUND', 'The version could not be read.');
  const parts: Uint8Array[] = [];
  let size = 0;
  for await (const part of response.body as unknown as AsyncIterable<Uint8Array>) {
    size += part.length;
    if (size > setupConfig.latestBytes) throw new YokaiError('INVALID_OUTPUT', 'The version answer was too large.');
    parts.push(part);
  }
  return Buffer.concat(parts).toString('utf8');
}

/** Checks what each provider needs, and runs installs, sign-ins and updates one job at a time. */
export class ProviderSetup {
  private job?: Job;
  private failures: SetupSnapshot['failures'] = [];
  private readonly reports = new Map<ExternalAgentProvider, Report>();
  private readonly reading = new Map<ExternalAgentProvider, Promise<Report>>();
  private readonly latest = new Map<ExternalAgentProvider, string>();
  private checking?: Promise<void>;
  private checkedAt?: number;
  private checkFailed = false;
  private readonly closing = new AbortController();

  constructor(private readonly options: Options) {}

  async snapshot(): Promise<SetupSnapshot> {
    const agents = this.options.agents();
    const ports = this.options.ports();
    const [external, models, lmStudio] = await Promise.all([
      Promise.all(externalAgentProvider.options.map((provider) => this.agentState(provider, agents[provider]))),
      ports && this.probe('Ollama', ports.ollama, '/api/tags').then((value) => localModels.safeParse(value).data?.models),
      ports && this.probe('LM Studio', ports.lmstudio, '/v1/models'),
    ]);
    const local = !ports ? [] : nativeAgentProvider.options.map((provider): ProviderSetupState => provider === 'ollama'
      ? {
        provider, installed: models !== undefined, updatable: false,
        ...(models ? { recommendedModel: models.some(({ name }) => name === setupConfig.ollamaModel) ? 'ready' as const : 'missing' as const } : {}),
      }
      : { provider, installed: lmStudio !== undefined, updatable: false });
    const job = this.job && {
      provider: this.job.provider, kind: this.job.kind, queued: [...this.job.queued],
      ...(this.job.percent === undefined ? {} : { percent: this.job.percent }),
    };
    return {
      providers: [...external, ...local],
      ...(job ? { job } : {}),
      failures: [...this.failures],
      checking: this.checking !== undefined,
      ...(this.checkedAt === undefined ? {} : { checkedAt: this.checkedAt }),
      checkFailed: this.checkFailed,
    };
  }

  /** What the last check found, from what is already known. */
  updates(): ProviderUpdates {
    const agents = this.options.agents();
    const updates = externalAgentProvider.options.flatMap((provider) => {
      const report = this.reports.get(provider);
      const latest = this.latest.get(provider);
      if (!report?.version || !latest || report.path !== agents[provider].path) return [];
      return this.updatable(provider, agents[provider], report.version)
        ? [{ provider, version: report.version, latest, command: this.updateCommand(provider) }] : [];
    });
    return { updates, checking: this.checking !== undefined };
  }

  /** Asks each vendor for its newest version of what is installed. One check at a time. */
  check(): Promise<void> {
    if (this.closing.signal.aborted) return Promise.resolve();
    this.checking ??= (async () => {
      const agents = this.options.agents();
      const installed = externalAgentProvider.options.filter((provider) => agents[provider].enabled && agents[provider].available);
      const fetchText = this.options.fetchText ?? fetchVendorText;
      const results = await Promise.all(installed.map(async (provider) => {
        await this.report(provider, agents[provider].path, true);
        try {
          const signal = AbortSignal.any([this.closing.signal, AbortSignal.timeout(setupConfig.latestMs)]);
          const latest = readLatest(provider, await fetchText(setupConfig.agents[provider].latest, signal));
          if (!latest) return false;
          this.latest.set(provider, latest);
          return true;
        } catch {
          return false;
        }
      }));
      this.checkFailed = results.includes(false);
      if (results.length === 0 || results.includes(true)) this.checkedAt = Date.now();
    })().finally(() => { this.checking = undefined; });
    return this.checking;
  }

  installCommand(provider: ExternalAgentProvider) {
    return setupConfig.agents[provider].install;
  }

  updateCommand(provider: ExternalAgentProvider) {
    return `${externalProviderConfig[provider].defaultExecutable.at(-1)} update`;
  }

  /** Runs the vendor's script. The caller has already confirmed it. */
  install(provider: ExternalAgentProvider) {
    return this.start(provider, 'install', [], async (job) => {
      if (process.platform === 'win32') throw new YokaiError('FORBIDDEN', 'Yokai cannot run install scripts on Windows.');
      const { code } = await this.run('/bin/bash', ['-c', `set -o pipefail; ${this.installCommand(provider)}`], {
        signal: job.controller.signal, ms: setupConfig.installMs, env: await this.environment(),
      });
      if (code !== 0) {
        throw new YokaiError('INTERNAL', `The install script failed (exit ${code ?? 'signal'}). Run the command in a terminal to see why.`);
      }
      const executable = path.join(this.options.home, ...externalProviderConfig[provider].defaultExecutable);
      if (!findAgentExecutable(executable)) {
        throw new YokaiError('INVALID_OUTPUT', `The script finished without creating ~/${externalProviderConfig[provider].defaultExecutable.join('/')}.`);
      }
    });
  }

  /** Runs the agent's own sign-in, which opens the browser and waits there for the person. */
  signIn(provider: ExternalAgentProvider) {
    return this.start(provider, 'signIn', [], async (job) => {
      const agent = this.options.agents()[provider];
      if (!agent.available) throw new YokaiError('NOT_FOUND', `${agentProviderNames[provider]} is not installed.`);
      const { code } = await this.run(agent.path, setupConfig.agents[provider].signIn, {
        // Some agents exit at once when their input is closed, so it stays open.
        signal: job.controller.signal, ms: setupConfig.signInMs, env: await this.environment(), input: true,
      });
      if (code !== 0) {
        const command = `${externalProviderConfig[provider].defaultExecutable.at(-1)} ${setupConfig.agents[provider].signIn.filter((arg) => !arg.startsWith('-')).join(' ')}`;
        throw new YokaiError('INTERNAL', `Sign in did not finish. Run "${command}" in a terminal to see why.`);
      }
    });
  }

  /** Runs each agent's own updater in turn. The caller has already confirmed it. */
  update(providers: readonly ExternalAgentProvider[]) {
    const [first, ...rest] = [...new Set(providers)];
    if (!first) return Promise.reject(new YokaiError('INVALID_REQUEST', 'Name a provider to update.'));
    return this.start(first, 'update', rest, async (job) => {
      const provider = job.provider as ExternalAgentProvider;
      const agent = this.options.agents()[provider];
      const name = agentProviderNames[provider];
      if (!agent.available || agent.custom) throw new YokaiError('FORBIDDEN', `Yokai cannot update this ${name} executable.`);
      const env = await this.environment();
      const prefix = this.npmPrefix(agent.path);
      // An npm install updates in the folder it came from, not in npm's current default.
      if (prefix) env.npm_config_prefix = prefix;
      const { code } = await this.run(agent.path, ['update'], { signal: job.controller.signal, ms: setupConfig.installMs, env });
      const report = await this.report(provider, agent.path, true);
      const latest = this.latest.get(provider);
      if (code !== 0 || (latest && report.version && isNewer(provider, latest, report.version))) {
        throw new YokaiError('INTERNAL', `The update stopped. ${name} is still on ${report.version ?? 'the same version'}. Run "${this.updateCommand(provider)}" in a terminal to see why.`);
      }
    });
  }

  /** Downloads the recommended Ollama model. */
  installModel() {
    return this.start('ollama', 'model', [], (job) => this.pull(job));
  }

  async cancel() {
    this.job?.controller.abort();
    await this.idle();
    return this.snapshot();
  }

  async idle() {
    await this.job?.done;
  }

  async dispose() {
    this.closing.abort();
    this.job?.controller.abort();
    await Promise.all([this.idle(), this.checking]);
  }

  private start(provider: ProviderId, kind: SetupJobKind, queued: ExternalAgentProvider[], work: (job: Job) => Promise<void>) {
    if (this.closing.signal.aborted) return Promise.reject(new YokaiError('CANCELLED', 'Workbench is closing.'));
    if (this.job) return Promise.reject(new YokaiError('BUSY', 'Another setup step is running.'));
    const job: Job = { provider, kind, queued, controller: new AbortController(), done: Promise.resolve() };
    this.job = job;
    this.failures = this.failures.filter((failure) => failure.provider !== provider && !queued.some((next) => next === failure.provider));
    job.done = (async () => {
      try {
        for (;;) {
          job.percent = undefined;
          try {
            await work(job);
            job.controller.signal.throwIfAborted();
            this.forget(job.provider);
            await this.options.onChanged(job.provider, kind);
          } catch (error) {
            if (job.controller.signal.aborted) return;
            const { message } = problem(error, { code: 'INTERNAL', message: 'The setup step failed.' });
            this.failures = [...this.failures.filter((failure) => failure.provider !== job.provider),
              { provider: job.provider, kind, message: message.slice(0, 300) }];
          }
          const next = job.queued.shift();
          if (!next) return;
          job.provider = next;
        }
      } finally {
        this.forget(job.provider);
        this.job = undefined;
      }
    })();
    return this.snapshot();
  }

  private forget(provider: ProviderId) {
    const external = externalAgentProvider.safeParse(provider);
    const report = external.success ? this.reports.get(external.data) : undefined;
    // Kept, so the screen has something to show, and read again at the next look.
    if (report) report.at = 0;
  }

  private async agentState(provider: ExternalAgentProvider, agent: Agent): Promise<ProviderSetupState> {
    const base = { provider, installed: agent.available, updatable: false, installCommand: this.installCommand(provider) };
    // An agent that is turned off is not run.
    if (!agent.available || !agent.enabled) return base;
    const { version, signIn } = await this.report(provider, agent.path);
    const latest = this.latest.get(provider);
    return {
      ...base, signIn,
      ...(version ? { version } : {}),
      ...(latest ? { latest } : {}),
      ...(version && this.updatable(provider, agent, version)
        ? { updatable: true, updateCommand: this.updateCommand(provider) } : {}),
    };
  }

  private updatable(provider: ExternalAgentProvider, agent: Agent, version: string) {
    const latest = this.latest.get(provider);
    return agent.enabled && agent.available && !agent.custom && latest !== undefined && isNewer(provider, latest, version);
  }

  private report(provider: ExternalAgentProvider, executable: string, fresh = false): Promise<Report> {
    const known = this.reports.get(provider);
    // While its updater or sign-in runs, an agent is not started again beside it.
    const busy = !fresh && this.job?.provider === provider;
    if (!fresh && known?.path === executable && (busy || Date.now() - known.at < setupConfig.statusFreshMs)) return Promise.resolve(known);
    const running = this.reading.get(provider);
    if (running && !fresh) return running;
    const read = (async (): Promise<Report> => {
      const env = await this.environment();
      const ask = (args: readonly string[]) => this.run(executable, args, {
        signal: this.closing.signal, ms: setupConfig.statusMs, env,
      }).catch(() => undefined);
      const [version, status] = await Promise.all([ask(['--version']), ask(setupConfig.agents[provider].status)]);
      const report: Report = {
        path: executable, at: Date.now(),
        version: version?.code === 0 ? versionPattern.exec(version.output)?.[0].slice(0, 60) : undefined,
        signIn: status ? readSignIn(provider, status.code, status.output) : 'unknown',
      };
      this.reports.set(provider, report);
      return report;
    })().finally(() => { if (this.reading.get(provider) === read) this.reading.delete(provider); });
    this.reading.set(provider, read);
    return read;
  }

  /** The npm folder an executable was installed into, if npm installed it. */
  private npmPrefix(executable: string) {
    try {
      const [prefix, inside] = realpathSync(executable).split(`${path.sep}lib${path.sep}node_modules${path.sep}`);
      return inside ? prefix : undefined;
    } catch {
      return undefined;
    }
  }

  private async environment() {
    const { env } = this.options;
    const environment: Record<string, string> = {};
    for (const key of [...setupConfig.environment, 'GROK_HOME', 'CURSOR_CONFIG_DIR']) {
      const value = env[key];
      if (value !== undefined) environment[key] = value;
    }
    environment.HOME = this.options.home;
    // Claude Code needs it to find its own sign-in in the macOS Keychain.
    environment.USER = userInfo().username;
    environment.PATH = [...(await this.options.path?.() ?? env.PATH ?? '').split(path.delimiter).filter(Boolean),
      ...(this.options.fallbackDirectories ?? setupConfig.fallbackDirectories), ...setupConfig.systemDirectories].join(path.delimiter);
    // The Codex script and updater would otherwise wait at a question nobody can see.
    environment.CODEX_NON_INTERACTIVE = '1';
    return environment;
  }

  /**
   * Runs one program in its own process group, without a terminal, and ends the whole group when it is
   * cancelled or takes too long. The output is read for a version or a state and is never shown or logged.
   */
  private run(file: string, args: readonly string[], { signal, ms, env, input = false }: {
    signal: AbortSignal; ms: number; env: Record<string, string>; input?: boolean;
  }) {
    const timeout = AbortSignal.timeout(ms);
    const stop = AbortSignal.any([signal, this.closing.signal, timeout]);
    return new Promise<{ code: number | null; output: string }>((resolve, reject) => {
      if (stop.aborted) return reject(new YokaiError('CANCELLED', 'The step was cancelled.'));
      const child = spawn(file, [...args], {
        cwd: this.options.home, env, detached: true, stdio: [input ? 'pipe' : 'ignore', 'pipe', 'pipe'],
      });
      let output = '';
      let kill: NodeJS.Timeout | undefined;
      const end = (how: NodeJS.Signals) => {
        try {
          if (child.pid) process.kill(-child.pid, how);
        } catch { /* The process group has already exited. */ }
      };
      const abort = () => {
        end('SIGTERM');
        kill = setTimeout(() => end('SIGKILL'), acpLimits.killGraceMs);
      };
      stop.addEventListener('abort', abort, { once: true });
      const collect = (chunk: string) => { output = (output + chunk).slice(-16_384); };
      child.stdout?.setEncoding('utf8').on('data', collect);
      child.stderr?.setEncoding('utf8').on('data', collect);
      child.stdin?.on('error', () => { /* It exited before reading. */ });
      child.once('error', () => {
        stop.removeEventListener('abort', abort);
        reject(new YokaiError('HOST_EXITED', 'Yokai could not start the program.'));
      });
      child.once('close', (code) => {
        clearTimeout(kill);
        stop.removeEventListener('abort', abort);
        if (timeout.aborted) reject(new YokaiError('TIMEOUT', 'It did not finish in time.'));
        else resolve({ code, output });
      });
    });
  }

  private async probe(name: string, port: number, route: string) {
    try {
      return await localModelHttp(name, port).capabilities(route, AbortSignal.timeout(setupConfig.probeMs));
    } catch {
      return undefined;
    }
  }

  private async pull(job: Job) {
    const model = setupConfig.ollamaModel;
    const ports = this.options.ports();
    if (!ports) throw new YokaiError('FORBIDDEN', 'Local models are turned off.');
    const http = localModelHttp('Ollama', ports.ollama);
    const stalled = new AbortController();
    const signal = AbortSignal.any([job.controller.signal, stalled.signal]);
    let timer: NodeJS.Timeout | undefined;
    const wait = () => {
      clearTimeout(timer);
      timer = setTimeout(() => stalled.abort(), setupConfig.stalledMs);
    };
    let largest = 0;
    let finished = false;
    const read = (line: string) => {
      if (!line.trim()) return;
      const event = pullEvent.safeParse(http.parse(line)).data;
      if (!event || event.error !== undefined) {
        throw new YokaiError('NOT_FOUND', `Ollama could not download ${model}. Run "ollama pull ${model}" to see why.`);
      }
      // A model has several layers. Report the largest, which is the download that takes time.
      if (event.total !== undefined && event.total >= largest) {
        largest = event.total;
        job.percent = Math.min(100, Math.floor((event.completed ?? 0) / event.total * 100));
      }
      finished ||= event.status === 'success';
    };

    try {
      wait();
      await http.local(job.controller.signal, async () => {
        const body = await http.send('/api/pull', signal, { model, stream: true });
        body.setEncoding('utf8');
        let pending = '';
        for await (const piece of body as AsyncIterable<string>) {
          wait();
          const lines = (pending + piece).split('\n');
          pending = lines.pop() ?? '';
          if (pending.length > 16_384) throw new YokaiError('INVALID_OUTPUT', 'Ollama sent an oversized update.');
          lines.forEach(read);
        }
        read(pending);
      });
    } finally {
      clearTimeout(timer);
    }
    if (!finished) throw new YokaiError('HOST_EXITED', 'Ollama stopped before the download finished.');
  }
}
