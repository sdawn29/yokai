import { z } from 'zod';
import { yokaiContext } from './yokai-context';
import { YokaiError } from '@yokai/workbench-contract';
import type { AccessLevel, AgentModels, AgentModelSettings, AgentUsage, PlanLimits } from '@yokai/workbench-contract';
import { acpLimits } from '../config/constants';
import type { AgentThread, TurnContext } from './adapter';
import type { ToolRegistry } from './agent-tools';
import { startAgentMcp } from './agent-mcp';
import { codexRpc } from './codex-rpc';
import type { CodexRpc } from './codex-rpc';
import { codexModels } from './codex-models';
import { codexEvents } from './codex-events';
import { codexLimits } from './codex-usage';
import { CodexWork, terminal } from './codex-work';
import { ContextWindowError, reportsContextOverflow } from './context-window';
import { agentEnvironment } from './executable';

const id = z.string().min(1).max(256);
const record = z.record(z.string(), z.unknown());
const threadResponse = z.object({
  thread: z.object({ id, forkedFromId: id.nullish() }), cwd: z.string(), model: id, reasoningEffort: id.nullish(),
  runtimeWorkspaceRoots: z.array(z.string()).optional(),
  sandbox: z.object({ type: z.literal('readOnly') }),
  approvalPolicy: z.literal('on-request'), approvalsReviewer: z.literal('user'),
});
const completed = z.object({ id, status: z.enum(['completed', 'failed', 'interrupted']),
  error: z.object({ message: z.string(), codexErrorInfo: z.unknown() }).nullish() });
const historyPage = z.object({
  nextCursor: z.string().nullish(),
  data: z.array(z.object({ id, status: z.string(), items: z.array(z.object({
    type: z.string(), text: z.string().optional(), content: z.unknown().optional(),
  })) })),
});
const plainPrompt = z.tuple([z.object({ type: z.literal('text'), text: z.string() })]);
// How current releases report a new or reused subagent on the parent's thread; `thread/started` is not sent for it.
const childActivity = z.object({ type: z.literal('subAgentActivity'), kind: z.enum(['started', 'interacted']), agentThreadId: id, agentPath: z.string() });
const childThread = z.object({ id, parentThreadId: id, agentNickname: z.string().nullish(), preview: z.string() });
const textInput = (text: string) => ({ type: 'text', text, text_elements: [] });

const readOnly = { type: 'readOnly', networkAccess: false };
const workspaceWrite = (roots: string[]) =>
  ({ type: 'workspaceWrite', writableRoots: roots, networkAccess: false, excludeTmpdirEnvVar: true, excludeSlashTmp: true });

/** What a turn tells Codex. A level that is ruled out asks, and so do Ask and Accept edits, where Yokai answers. */
function permissions(access: AccessLevel, limits: Awaited<ReturnType<typeof codexModels>>['limits'], roots: string[]) {
  if (access === 'full' && limits.full) {
    return { sandboxPolicy: { type: 'dangerFullAccess' }, approvalPolicy: 'never', approvalsReviewer: 'user' };
  }
  if (access === 'auto' && limits.auto) {
    return { sandboxPolicy: workspaceWrite(roots), approvalPolicy: 'on-request', approvalsReviewer: 'auto_review' };
  }
  // `untrusted` asks before every patch and any command Codex does not know to be harmless.
  return limits.untrusted
    ? { sandboxPolicy: limits.workspace ? workspaceWrite(roots) : readOnly, approvalPolicy: 'untrusted', approvalsReviewer: 'user' }
    : { sandboxPolicy: readOnly, approvalPolicy: 'on-request', approvalsReviewer: 'user' };
}

/** For a review: the person's MCP servers, apps, plugins and web search, which the read-only sandbox does not reach, are off. */
async function nothingLoaded(server: CodexRpc) {
  const { config } = await server.request('config/read', {}, z.object({ config: z.object({ mcp_servers: z.record(z.string(), z.unknown()).nullish() }) }));
  return { mcp_servers: Object.fromEntries(Object.keys(config.mcp_servers ?? {}).map((name) => [name, { enabled: false }])),
    features: { apps: false, plugins: false }, web_search: 'disabled' };
}

export function codexAgent(executable: string, workspace: string, additionalDirectories: string[],
  modelsChanged: (models?: AgentModels) => void, initialModel?: string, tools?: ToolRegistry,
  initialSettings?: AgentModelSettings, ephemeral = false, trusted = false, review = false): AgentThread {
  const lifetime = new AbortController();
  const turnMs = review ? acpLimits.reviewMs : acpLimits.promptMs;
  const roots = [workspace, ...additionalDirectories];
  const work = new CodexWork();
  let usage: ((usage: AgentUsage) => void) | undefined;
  let reportLimits: ((limits: PlanLimits) => void) | undefined;
  const limits = codexLimits();
  let mcp: Awaited<ReturnType<typeof startAgentMcp>>;
  let catalog: Awaited<ReturnType<typeof codexModels>>;
  let selection: AgentModels;
  let rpc: CodexRpc | undefined;
  let remote: string | undefined;
  let active: { id?: string; events: ReturnType<typeof codexEvents>; finish(error?: YokaiError): void;
    signal: AbortSignal; queue: Promise<void> } | undefined;
  const children = new Map<string, string>();
  /** The last turn's events, which a subagent that outlives the turn still reports to. */
  let latest: ReturnType<typeof codexEvents> | undefined;

  function disconnect(error: YokaiError) {
    rpc = undefined;
    work.disconnect();
    children.clear();
    active?.finish(error);
  }

  async function terminals(threadId: string) {
    const server = rpc;
    if (!server || !remote) return;
    const list = await server.list('thread/backgroundTerminals/list', { threadId }, terminal);
    if (server !== rpc) return;
    work.terminals(remote, threadId, list);
  }

  function notify(method: string, data: unknown) {
    if (method === 'account/rateLimits/updated') {
      const report = limits(data);
      if (report) reportLimits?.(report);
      return;
    }
    if (!remote || !data) return;
    const params = record.parse(data);
    const { threadId, turnId } = params;
    const run = active;
    if (!run) {
      if (typeof threadId !== 'string' || threadId === remote) return;
      if (method === 'turn/started') {
        const turn = z.object({ id }).parse(params.turn);
        if (work.resumeChild(remote, threadId)) children.set(threadId, turn.id);
      } else if (work.activeChild(threadId) && method === 'turn/completed') {
        const turn = completed.parse(params.turn);
        if (turn.id === children.get(threadId)) {
          children.delete(threadId);
          work.finishChild(threadId, turn.status);
          void terminals(threadId).catch(() => {});
        }
      } else if (work.activeChild(threadId) && turnId === children.get(threadId)) latest?.notify(method, params, remote, threadId);
      return;
    }
    if (method === 'thread/started') {
      const child = childThread.safeParse(params.thread).data;
      if (child?.parentThreadId === remote && !run.signal.aborted) {
        work.startChild(remote, child.id, child.agentNickname ?? 'Subagent', child.preview);
      }
      return;
    }
    if (typeof threadId !== 'string') return;
    const main = threadId === remote;
    if (method === 'turn/started') {
      const turn = z.object({ id }).parse(params.turn);
      if (!main && !run.signal.aborted && work.resumeChild(remote, threadId)) children.set(threadId, turn.id);
      return;
    }
    if (!main && !work.activeChild(threadId)) return;
    const expected = main ? run.id : children.get(threadId);
    if (!expected) return;
    if (method === 'turn/completed') {
      const turn = completed.parse(params.turn);
      if (turn.id !== expected) return;
      void terminals(threadId).catch(() => {});
      if (!main) {
        children.delete(threadId);
        work.finishChild(threadId, turn.status);
      } else if (turn.status === 'completed') run.finish();
      else if (turn.status === 'interrupted') run.finish(new YokaiError('CANCELLED', 'Codex stopped.'));
      else if (reportsContextOverflow(turn.error?.message) || reportsContextOverflow(turn.error?.codexErrorInfo)) run.finish(new ContextWindowError());
      else run.finish(new YokaiError('INTERNAL', 'Codex could not finish the turn. Check CLI sign-in and model access.'));
    } else if (turnId === expected && !run.signal.aborted) {
      const child = main && (method === 'item/started' || method === 'item/completed') && childActivity.safeParse(params.item).data;
      if (child) {
        const name = child.agentPath.split('/').at(-1)!;
        if (child.kind === 'started') work.announceChild(remote, child.agentThreadId, name);
        else work.nameChild(child.agentThreadId, name);
      } else run.events.notify(method, params, remote, threadId);
    }
  }

  async function request(method: string, data: unknown) {
    const params = record.parse(data);
    const { threadId, turnId } = params;
    const run = active;
    const deny = method.endsWith('/requestApproval') ? { decision: 'decline' } : undefined;
    if (!run || !remote || typeof threadId !== 'string' || typeof turnId !== 'string') return deny;
    const child = work.activeChild(threadId);
    if (threadId === remote ? turnId !== run.id : !child || children.get(threadId) !== turnId) return deny;
    const answer = run.queue.then(async () => {
      const valid = () => active === run && !run.signal.aborted && !child?.signal.aborted;
      if (!valid()) return deny;
      const response = await run.events.request(method, params, child);
      return valid() ? response : deny;
    });
    run.queue = answer.then(() => {}, () => {});
    return answer;
  }

  async function connect(resumeId?: string, lastTurnId?: string) {
    const env = await agentEnvironment();
    if (lifetime.signal.aborted) throw new YokaiError('CANCELLED', 'Codex connection cancelled.');
    const server = codexRpc(executable, workspace, lifetime.signal, env, { notify, request, disconnected: disconnect });
    rpc = server;
    try {
      await server.initialize();
      catalog = await codexModels(server, workspace);
      if (!resumeId) selection = catalog.select(initialModel, initialSettings);
      if (tools && !mcp) mcp = await startAgentMcp(tools, lifetime.signal, 'Codex');
      const endpoint = mcp?.configuration;
      const bridge = endpoint?.type === 'http' ? { mcp_servers: { yokai: { url: endpoint.url,
        http_headers: { Authorization: endpoint.headers[0]!.value },
        // A call may wait for the person to answer. Codex would give up after a minute.
        tool_timeout_sec: 3700 } } } : undefined;
      // Loads the folders' own `.codex` settings for this thread, without writing to the person's Codex config.
      const config = review ? await nothingLoaded(server) : trusted
        ? { ...bridge, projects: Object.fromEntries(roots.map((root) => [root, { trust_level: 'trusted' }])) }
        : bridge;
      const method = lastTurnId ? 'thread/fork' : resumeId ? 'thread/resume' : 'thread/start';
      const response = await server.request(method, {
        ...(resumeId ? { threadId: resumeId, excludeTurns: true } : { model: selection.current, ephemeral }),
        ...(lastTurnId && { lastTurnId, deferGoalContinuation: true }),
        ...(!ephemeral && { developerInstructions: yokaiContext({ agent: 'Codex', visuals: Boolean(bridge), browser: Boolean(bridge && tools?.browser?.()), devServer: Boolean(bridge && tools?.devServer?.()), threads: Boolean(bridge && tools?.threads?.()), folders: roots }) }),
        cwd: workspace, runtimeWorkspaceRoots: roots, sandbox: 'read-only', approvalPolicy: 'on-request', approvalsReviewer: 'user', config,
      }, threadResponse);
      const confirmed = response.runtimeWorkspaceRoots ?? [response.cwd];
      const wrongThread = lastTurnId
        ? response.thread.id === resumeId || response.thread.forkedFromId !== resumeId
        : resumeId && response.thread.id !== resumeId;
      if (wrongThread || response.cwd !== workspace ||
        confirmed.length !== roots.length || !roots.every((root) => confirmed.includes(root))) {
        throw new YokaiError('FORBIDDEN', 'Codex did not confirm the original thread and workspace folders.');
      }
      if (resumeId) selection = catalog.select(response.model, { effort: response.reasoningEffort ?? undefined });
      if (selection.current !== response.model) throw new YokaiError('INVALID_OUTPUT', 'Codex did not confirm the selected model.');
      remote = response.thread.id;
      modelsChanged(selection);
      // An account without a plan refuses this.
      if (reportLimits) void server.request('account/rateLimits/read', undefined, record).then((answer) => {
        const report = limits(answer, true);
        if (report && server === rpc) reportLimits?.(report);
      }).catch(() => {});
      return server;
    } catch (error) {
      server.close();
      throw error;
    }
  }

  return {
    watchUsage(listener) { usage = listener; },
    watchLimits(listener) { reportLimits = listener; },
    watchWork(listener) { work.watch(listener); },
    async stopWork(id) {
      if (!rpc || !remote) throw new YokaiError('NOT_FOUND', 'No connected task.');
      const server = rpc;
      await work.stop(id, (threadId, processId) =>
        server.request('thread/backgroundTerminals/terminate', { threadId, processId }, z.object({ terminated: z.boolean() })));
    },
    resumableSession: () => remote,
    async recoverForkPoints(turns) {
      // Older Yokai versions saved the thread ID alone. Never infer a fork point by position alone.
      if (!rpc || !remote || !turns.length || turns.some((turn) => turn.provider !== 'codex')) return {};
      const timeout = AbortSignal.timeout(3000);
      const points: Record<string, string> = {};
      let cursor: string | null | undefined;
      let index = 0;
      do {
        const page = await rpc.request('thread/turns/list', {
          threadId: remote, sortDirection: 'asc', itemsView: 'full', limit: 8, cursor,
        }, historyPage, timeout);
        if (!page.data.length) return {};
        for (const entry of page.data) {
          const turn = turns[index++];
          if (!turn) return {};
          if (turn.status !== 'completed' || entry.status !== 'completed' || turn.attachments ||
            turn.steers?.length || turn.responseTruncated || !turn.response) continue;
          const prompts = entry.items.filter((item) => item.type === 'userMessage');
          const prompt = plainPrompt.safeParse(prompts[0]?.content).data;
          const reply = entry.items.filter((item) => item.type === 'agentMessage').map((item) => item.text).join('');
          if (prompts.length === 1 && prompt?.[0].text === turn.prompt && reply === turn.response) points[turn.id] = entry.id;
        }
        cursor = page.nextCursor;
      } while (cursor);
      return index === turns.length ? points : {};
    },
    async fork(threadId, lastTurnId) {
      await connect(threadId, lastTurnId);
      return { sessionId: remote!, models: selection };
    },
    async resume(threadId) { await connect(threadId); },
    async setModel(modelId, settings) {
      if (!rpc || active) throw new YokaiError('BUSY', 'Reconnect or finish the Codex turn before changing models.');
      selection = catalog.select(modelId, { effort: modelId === selection.current ? selection.effort?.current : undefined, ...settings });
      modelsChanged(selection);
    },
    async run({ prompt, attachments, planMode, access = 'ask' }, context) {
      const { signal } = context;
      signal.throwIfAborted();
      let deadline: NodeJS.Timeout | undefined;
      let endTools: (() => void) | undefined;
      const abort = () => {
        const turnId = active?.id;
        const error = new YokaiError('CANCELLED', 'Codex stopped.');
        if (!turnId) return rpc?.close(error);
        clearTimeout(deadline);
        deadline = setTimeout(() => rpc?.close(error), acpLimits.cancelGraceMs);
        const server = rpc;
        const interrupted = active;
        void server?.request('turn/interrupt', { threadId: remote, turnId }, z.object({})).catch(() => {
          if (active === interrupted) server.close(error);
        });
      };
      signal.addEventListener('abort', abort, { once: true });
      try {
        const server = rpc ?? await connect(remote);
        signal.throwIfAborted();
        if (planMode && !selection.supportsPlanMode) {
          throw new YokaiError('INVALID_INPUT', 'This Codex server does not support Plan mode. No prompt was sent.');
        }
        const input: object[] = prompt ? [textInput(prompt)] : [];
        for (const file of attachments ?? []) {
          if (file.kind === 'text') input.push(textInput('Attached text file ' + JSON.stringify(file.name) + ':\n' + file.text));
          else if (catalog.images(selection.current)) input.push({ type: 'image', url: 'data:' + file.mimeType + ';base64,' + file.data });
          else throw new YokaiError('FORBIDDEN', 'Choose a Codex model with image input.');
        }
        // A person answering a question or approval is outside the agent's response deadline.
        const expire = () => server.close(new YokaiError('TIMEOUT', 'Codex turn timed out.'));
        let waiting = 0;
        const wait = async <T>(ask: () => Promise<T>) => {
          waiting++;
          clearTimeout(deadline);
          try { return await ask(); }
          finally {
            if (!--waiting && active === run && !signal.aborted) deadline = setTimeout(expire, turnMs);
          }
        };
        const turn: TurnContext = {
          ...context,
          requestApproval: (...args) => wait(() => context.requestApproval(...args)),
          requestAnswers: context.requestAnswers && ((...args) => wait(() => context.requestAnswers!(...args))),
        };
        endTools = mcp?.beginTurn(turn);
        const done = new Promise<YokaiError | undefined>((finish) => {
          latest = codexEvents(turn, work, usage);
          active = { events: latest, finish, signal, queue: Promise.resolve() };
        });
        const run = active!;
        const result = await server.request('turn/start', { threadId: remote, input, model: selection.current,
          effort: selection.effort?.current,
          ...(planMode || ephemeral ? { sandboxPolicy: readOnly, approvalPolicy: 'on-request', approvalsReviewer: 'user' }
            : permissions(access, catalog.limits, roots)),
          ...(selection.supportsPlanMode && { collaborationMode: {
            mode: planMode ? 'plan' : 'default',
            settings: { model: selection.current, reasoning_effort: selection.effort?.current ?? null, developer_instructions: null },
          } }) }, z.object({ turn: z.object({ id }) }));
        const expectedTurnId = run.id = result.turn.id;
        if (!waiting) deadline = setTimeout(expire, turnMs);
        context.enableSteering?.(async (text) => {
          if (active !== run || signal.aborted) throw new YokaiError('CANCELLED', 'This turn has ended.');
          await server.request('turn/steer', { threadId: remote, expectedTurnId, input: [textInput(text)] },
            z.object({ turnId: z.literal(expectedTurnId) }), signal).catch(() => {
            throw new YokaiError('BUSY', 'Codex cannot take instructions now. Check the response before retrying.');
          });
        });
        const error = await done;
        if (error) throw error;
        context.recordTurnId?.(expectedTurnId);
      } catch (error) {
        // Never submit another prompt on a connection with an unconfirmed start.
        if (active && !active.id) rpc?.close();
        throw error;
      } finally {
        clearTimeout(deadline);
        signal.removeEventListener('abort', abort);
        active = undefined;
        endTools?.();
      }
    },
    close() { lifetime.abort(); },
  };
}
