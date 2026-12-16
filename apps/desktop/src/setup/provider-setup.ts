import { spawn } from 'node:child_process';
import path from 'node:path';
import { z } from 'zod';
import { problem, YokaiError } from '@yokai/workbench-contract';
import type { ExternalAgentProvider, NativeAgentProvider, SetupSnapshot, SetupStep, SetupStepId } from '@yokai/workbench-contract';
import { findAgentExecutable } from '../agents/executable';
import { localModelHttp } from '../agents/local-model-http';
import { acpLimits, setupConfig, setupGuides } from '../config/constants';

interface Options {
  home: string;
  env: NodeJS.ProcessEnv;
  fallbackDirectories?: readonly string[];
  /** Whether each agent's configured executable can run. */
  executables(): Record<ExternalAgentProvider, boolean>;
  ports(): Record<NativeAgentProvider, number>;
  onInstalled(id: SetupStepId): Promise<void>;
}

interface Job {
  id: SetupStepId;
  percent?: number;
  controller: AbortController;
  done: Promise<void>;
}

const localModels = z.object({ models: z.array(z.object({ name: z.string() })) });
const pullEvent = z.object({
  status: z.string().optional(),
  error: z.string().optional(),
  total: z.number().positive().optional(),
  completed: z.number().nonnegative().optional(),
});

/** Checks what each provider needs and runs the few installs Yokai can do. */
export class ProviderSetup {
  private job?: Job;
  private failure?: SetupSnapshot['failure'];
  private disposed = false;

  constructor(private readonly options: Options) {}

  async snapshot(): Promise<SetupSnapshot> {
    const installing = this.job && { id: this.job.id, ...(this.job.percent === undefined ? {} : { percent: this.job.percent }) };
    const failure = this.failure;
    const available = this.options.executables();
    const ports = this.options.ports();
    const [models, lmStudio] = await Promise.all([
      this.probe('Ollama', ports.ollama, '/api/tags').then((value) => localModels.safeParse(value).data?.models),
      this.probe('LM Studio', ports.lmstudio, '/v1/models'),
    ]);
    const npm = this.npm();
    const model = setupConfig.ollamaModel;
    const found = (done: boolean) => done ? 'done' as const : 'missing' as const;
    const step = (input: Omit<SetupStep, 'guide' | 'install'> & { install?: boolean }): SetupStep =>
      ({ install: false, ...input, guide: Object.hasOwn(setupGuides, input.id) });
    const packageStep = (id: keyof typeof setupConfig.packages, provider: ExternalAgentProvider, title: string,
      done: boolean, purpose: string) => {
      const { name, version } = setupConfig.packages[id];
      return step({
        id, provider, title, state: found(done), install: !done && npm !== undefined,
        detail: done ? `${purpose} Found on this computer.`
          : npm ? `${purpose} Installs version ${version}.` : `${purpose} Yokai could not find npm. Install Node.js first.`,
        command: `npm install --global --prefix ~/${setupConfig.prefix} ${name}@${version}`,
      });
    };
    const signIn = (id: 'grokLogin' | 'codexLogin' | 'claudeLogin' | 'cursorLogin', provider: ExternalAgentProvider, name: string, args: string) =>
      step({
        id, provider, title: 'Sign in', state: 'unchecked', command: `${this.invocation(name)} ${args}`,
        detail: 'Run this in a terminal. Yokai does not read your account.',
      });
    const pulled = models?.some(({ name }) => name === model) ?? false;

    return {
      steps: [
        step({
          id: 'grokCli', provider: 'grok', title: 'Grok Build CLI', state: found(available.grok),
          detail: available.grok ? 'Runs Grok Build and handles sign-in. Found on this computer.'
            : 'Runs Grok Build and handles sign-in. Run xAI’s installer in a terminal.',
          command: setupConfig.grokCliCommand,
        }),
        signIn('grokLogin', 'grok', 'grok', 'login'),
        packageStep('codexCli', 'codex', 'Codex CLI', available.codex, 'Runs Codex App Server and handles sign-in.'),
        signIn('codexLogin', 'codex', 'codex', 'login'),
        step({
          id: 'claudeCli', provider: 'claude', title: 'Claude Code CLI', state: found(available.claude),
          detail: available.claude ? 'Runs Claude Code and handles sign-in. Found on this computer.'
            : 'Runs Claude Code and handles sign-in. Run Anthropic’s installer in a terminal.',
          command: setupConfig.claudeCliCommand,
        }),
        signIn('claudeLogin', 'claude', 'claude', 'auth login'),
        step({
          id: 'cursorCli', provider: 'cursor', title: 'Cursor CLI', state: found(available.cursor),
          detail: available.cursor ? 'Runs Cursor and handles sign-in. Found on this computer.'
            : 'Runs Cursor and handles sign-in. Run Cursor’s installer in a terminal.',
          command: setupConfig.cursorCliCommand,
        }),
        signIn('cursorLogin', 'cursor', 'cursor-agent', 'login'),
        step({
          id: 'ollamaApp', provider: 'ollama', title: 'Ollama', state: found(models !== undefined),
          detail: models ? `Running on port ${ports.ollama}.` : `Install and open Ollama. Yokai looks for it on port ${ports.ollama}.`,
        }),
        step({
          id: 'ollamaModel', provider: 'ollama', title: `Recommended model: ${model}`, state: found(pulled),
          install: models !== undefined && !pulled,
          detail: pulled ? 'Downloaded.' : 'A small model that can call tools. The download is a few gigabytes.',
          command: `ollama pull ${model}`,
        }),
        step({
          id: 'lmStudioApp', provider: 'lmstudio', title: 'LM Studio server', state: found(lmStudio !== undefined),
          detail: lmStudio !== undefined ? `Running on port ${ports.lmstudio}.`
            : 'Install LM Studio, load a model and start its local server under Developer.',
        }),
      ],
      ...(installing ? { installing } : {}),
      ...(failure ? { failure } : {}),
    };
  }

  /** Starts one install and returns while it runs. The caller has already confirmed it. */
  install(id: SetupStepId): Promise<SetupSnapshot> {
    if (this.disposed) return Promise.reject(new YokaiError('CANCELLED', 'Workbench is closing.'));
    if (this.job) return Promise.reject(new YokaiError('BUSY', 'Another install is running.'));
    let run: (job: Job) => Promise<void>;
    if (id === 'ollamaModel') run = (job) => this.pull(job);
    else if (Object.hasOwn(setupConfig.packages, id)) {
      const npm = this.npm();
      if (!npm) return Promise.reject(new YokaiError('NOT_FOUND', 'Yokai could not find npm. Install Node.js first.'));
      run = (job) => this.installPackage(npm, id as keyof typeof setupConfig.packages, job.controller.signal);
    } else return Promise.reject(new YokaiError('FORBIDDEN', 'Yokai cannot install this step.'));

    const job: Job = { id, controller: new AbortController(), done: Promise.resolve() };
    this.job = job;
    this.failure = undefined;
    job.done = (async () => {
      try {
        await run(job);
        job.controller.signal.throwIfAborted();
        await this.options.onInstalled(id);
      } catch (error) {
        if (!job.controller.signal.aborted) {
          const { message } = problem(error, { code: 'INTERNAL', message: 'The install failed.' });
          this.failure = { id, message: message.slice(0, 300) };
        }
      } finally {
        this.job = undefined;
      }
    })();
    return this.snapshot();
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
    this.disposed = true;
    this.job?.controller.abort();
    await this.idle();
  }

  private directories() {
    return (this.options.env.PATH ?? '').split(path.delimiter).filter(Boolean);
  }

  private find(name: string) {
    const directories = [...this.directories(), path.join(this.options.home, setupConfig.prefix, 'bin'),
      ...(this.options.fallbackDirectories ?? setupConfig.fallbackDirectories)];
    for (const directory of directories) {
      const executable = findAgentExecutable(path.join(directory, name));
      if (executable) return executable;
    }
    return undefined;
  }

  /** The name to type in a terminal, or the full path when it is not on PATH. */
  private invocation(name: string) {
    if (this.directories().some((directory) => findAgentExecutable(path.join(directory, name)))) return name;
    const local = path.join(this.options.home, setupConfig.prefix, 'bin', name);
    return findAgentExecutable(local) ? `~/${setupConfig.prefix}/bin/${name}` : name;
  }

  private npm() {
    return process.platform === 'win32' ? undefined : this.find('npm');
  }

  private async probe(name: string, port: number, route: string) {
    try {
      return await localModelHttp(name, port).capabilities(route, AbortSignal.timeout(setupConfig.probeMs));
    } catch {
      return undefined;
    }
  }

  private async installPackage(npm: string, id: keyof typeof setupConfig.packages, signal: AbortSignal) {
    const { name, version, executable } = setupConfig.packages[id];
    const { home, env } = this.options;
    const prefix = path.join(home, setupConfig.prefix);
    const environment = Object.fromEntries(setupConfig.environment.flatMap((key) => {
      const value = env[key];
      return value === undefined ? [] : [[key, value]];
    }));
    // npm is a Node script, so its own folder must be searchable for `node`.
    environment.PATH = [path.dirname(npm), ...this.directories()].join(path.delimiter);
    const timeout = AbortSignal.timeout(setupConfig.installMs);
    const stop = AbortSignal.any([signal, timeout]);
    stop.throwIfAborted();

    await new Promise<void>((resolve, reject) => {
      const child = spawn(npm, ['install', '--global', '--prefix', prefix, '--no-audit', '--no-fund', `${name}@${version}`], {
        cwd: home, env: environment, detached: true, stdio: ['ignore', 'ignore', 'pipe'],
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
      child.stderr.setEncoding('utf8');
      child.stderr.on('data', (chunk: string) => { output = (output + chunk).slice(-4096); });
      child.once('error', () => reject(new YokaiError('HOST_EXITED', 'Yokai could not start npm.')));
      child.once('close', (code) => {
        clearTimeout(kill);
        stop.removeEventListener('abort', abort);
        if (timeout.aborted) reject(new YokaiError('TIMEOUT', 'npm did not finish in time.'));
        else if (code === 0) resolve();
        else {
          // Only the error code leaves this process. npm output can repeat registry details.
          const reason = /npm (?:error|ERR!) code (\w{1,40})/.exec(output)?.[1];
          reject(new YokaiError('INTERNAL', `npm could not install ${name}${reason ? ` (${reason})` : ''}. Run the command in a terminal to see why.`));
        }
      });
    });
    if (!findAgentExecutable(path.join(prefix, 'bin', executable))) {
      throw new YokaiError('INVALID_OUTPUT', `npm finished without creating ~/${setupConfig.prefix}/bin/${executable}.`);
    }
  }

  private async pull(job: Job) {
    const model = setupConfig.ollamaModel;
    const http = localModelHttp('Ollama', this.options.ports().ollama);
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
