export const workbenchScheme = 'yokai';
export const workbenchHost = 'workbench';
export const workbenchOrigin = `${workbenchScheme}://${workbenchHost}`;
export const workbenchUrl = `${workbenchOrigin}/index.html`;
export const confirmationUrl = `${workbenchOrigin}/confirm.html`;
export const pointerUrl = `${workbenchOrigin}/pointer.html`;
/** Where a phone connects. The environment variables keep a test off the real port and off the network. */
export const remoteConfig = { port: 47821, portEnv: 'YOKAI_REMOTE_PORT', bindEnv: 'YOKAI_REMOTE_BIND' } as const;
export const mockAgentConfig = { chunkDelayMs: 400 } as const;
export const projectStorage = {
  legacyFilename: 'projects.json',
  pathLength: 4096,
  fileBytes: 1024 * 1024,
} as const;
export const agentHistoryStorage = {
  legacyFilename: 'threads.json',
  fileBytes: 32 * 1024 * 1024,
  checkpointMs: 250,
} as const;

export const desktopLimits = {
  rendererOperations: 32,
  agentUpdateDelayMs: 50,
  /** The Pull requests tab may read from a network. */
  viewCallMs: 30_000,
} as const;

/** Hash routing changes the location within the trusted document. */
export function isWorkbenchDocument(url: string | undefined): boolean {
  return url?.split('#', 1)[0] === workbenchUrl;
}

export const acpLimits = {
  environment: ['PATH', 'HOME', 'USERPROFILE', 'SystemRoot', 'TMPDIR', 'TMP', 'TEMP', 'LANG', 'LC_ALL'],
  maxMessageBytes: 4 * 1024 * 1024,
  setupMs: 15_000,
  /** Reading a model list, which nothing waits on. Cursor has taken over 20 seconds. */
  discoveryMs: 60_000,
  /** How long a new session has to say which commands it offers. */
  commandsMs: 5_000,
  promptMs: 180_000,
  /** A review reads a whole change, so its one turn may take as long as the review may. */
  reviewMs: 600_000,
  cancelGraceMs: 2_000,
  killGraceMs: 1_000,
} as const;

export const grokAcp = {
  executableEnv: 'YOKAI_GROK',
  homeEnv: 'GROK_HOME',
  defaultExecutable: ['.grok', 'bin', 'grok'],
  // Options of `grok` go before `agent`, and options of the agent go before its transport.
  globalArgs: ['--no-auto-update'],
  trustFlag: '--trust',
  // Its strict sandbox, and no questions. `minimal` reads less, but no file tool runs in it (grok 1.0.116).
  reviewArgs: ['--sandbox', 'strict', '--permission-mode', 'dontAsk'],
  agentArgs: ['agent', '--no-leader', 'stdio'],
  // Sign-ins that need no browser, in the order Grok Build itself prefers them.
  authMethods: ['cached_token', 'xai.api_key'],
} as const;

export const cursorAcp = {
  executableEnv: 'YOKAI_CURSOR_AGENT',
  configEnv: 'CURSOR_CONFIG_DIR',
  // The installer also adds `agent`, a name other agents take too.
  defaultExecutable: ['.local', 'bin', 'cursor-agent'],
  args: ['acp'],
  additionalRootFlag: '--add-dir',
  trustFlag: '--trust',
  reviewArgs: ['--sandbox', 'enabled'],
  // Asks for a model, its effort and its context length as separate settings.
  // `subagents` has Cursor report its subagents as they run, and wait for them before it ends a turn.
  clientCapabilities: { _meta: { parameterizedModelPicker: true, subagents: true } },
  permissionCommands: ['auto-run', 'auto-review', 'yolo'],
} as const;

export const claudeCli = {
  executableEnv: 'YOKAI_CLAUDE',
  defaultExecutable: ['.local', 'bin', 'claude'],
} as const;

export const codexCli = {
  executableEnv: 'YOKAI_CODEX',
  defaultExecutable: ['.local', 'bin', 'codex'],
} as const;

export const ollamaConfig = {
  modelEnv: 'YOKAI_OLLAMA_MODEL',
  portEnv: 'YOKAI_OLLAMA_PORT',
  defaultPort: 11434,
} as const;

export const lmStudioConfig = {
  modelEnv: 'YOKAI_LM_STUDIO_MODEL',
  portEnv: 'YOKAI_LM_STUDIO_PORT',
  defaultPort: 1234,
} as const;

export const devServerToolLimits = {
  /** Characters of the newest output an agent is given. */
  output: 12_000,
  /** How long starting it waits for an address or a failure. */
  startMs: 25_000,
} as const;

export const browserToolLimits = {
  /** Uses of the browser in one turn. Trying out a page takes many small steps. */
  calls: 100,
  /** How long an agent waits for a page the person took over. */
  takenOverMs: 45_000,
  loadMs: 20_000,
  /** How long a page may take to answer. One with a dialog open never does. */
  answerMs: 10_000,
  typed: 16_384,
  console: 100,
  requests: 200,
  pictureWidth: 1280,
} as const;

export const threadToolLimits = {
  /** Threads in one list. */
  listed: 50,
  /** Characters of one message or reply. */
  message: 8_000,
  /** Changed files named for one turn. */
  paths: 40,
} as const;

export const agentToolLimits = {
  /** Calls in one response. Each still asks, so this only stops an agent that repeats itself. */
  toolCalls: 64,
  tools: 16,
  toolSchemaBytes: 16_384,
  toolResultBytes: 32_768,
  toolErrorChars: 4_096,
} as const;

export const nativeLimits = {
  ...agentToolLimits,
  /** Every result is sent again with each round, so together they have to fit in `requestBytes`. */
  toolCalls: 12,
  toolResultBytes: 6_144,
  host: '127.0.0.1',
  capabilityTimeoutMs: 5_000,
  responseBytes: 1_048_576,
  outputTokens: 2_048,
  turnTimeoutMs: 180_000,
  rounds: 8,
  historyTurns: 8,
  historyChars: 16_384,
  requestBytes: 131_072,
} as const;

export const settingsStorage = {
  location: ['workbench', 'settings.json'],
  fileBytes: 96 * 1024,
} as const;

export const externalProviderConfig = { grok: grokAcp, codex: codexCli, claude: claudeCli, cursor: cursorAcp } as const;
export const localProviderConfig = { ollama: ollamaConfig, lmstudio: lmStudioConfig } as const;

/**
 * Everything Yokai can install, sign in to or update. The renderer only names a provider.
 * Each install command is the one the vendor publishes, and each script is downloaded when it runs.
 */
export const setupConfig = {
  fallbackDirectories: ['/opt/homebrew/bin', '/usr/local/bin'],
  /** Where the install scripts find `uname`, `tar` and the rest, after the person's own PATH. */
  systemDirectories: ['/usr/bin', '/bin'],
  environment: [...acpLimits.environment, 'SHELL', 'HTTP_PROXY', 'HTTPS_PROXY', 'NO_PROXY', 'http_proxy', 'https_proxy', 'no_proxy', 'NODE_EXTRA_CA_CERTS'],
  agents: {
    claude: {
      install: 'curl -fsSL https://claude.ai/install.sh | bash',
      signIn: ['auth', 'login'], status: ['auth', 'status'],
      latest: 'https://downloads.claude.ai/claude-code-releases/latest',
    },
    codex: {
      install: 'curl -fsSL https://chatgpt.com/codex/install.sh | sh',
      signIn: ['login'], status: ['login', 'status'],
      latest: 'https://releases.openai.com/codex/channels/latest',
    },
    cursor: {
      install: 'curl https://cursor.com/install -fsS | bash',
      signIn: ['login'], status: ['status', '--format', 'json'],
      // Cursor publishes no version number apart from the one its install script names.
      latest: 'https://cursor.com/install',
    },
    grok: {
      install: 'curl -fsSL https://x.ai/cli/install.sh | bash',
      signIn: ['login', '--oauth'], status: ['--no-auto-update', 'models'],
      latest: 'https://x.ai/cli/stable',
    },
  },
  ollamaModel: 'qwen3:4b',
  installMs: 600_000,
  signInMs: 300_000,
  stalledMs: 120_000,
  /** A local server answering, or an agent saying its version or sign-in. */
  probeMs: 1_000,
  statusMs: 8_000,
  /** How long a version and sign-in answer is reused. */
  statusFreshMs: 30_000,
  latestMs: 15_000,
  latestBytes: 1024 * 1024,
  checkEveryMs: 24 * 60 * 60 * 1000,
  /** `off` stops the automatic update checks, of agents and of Yokai, for tests and offline use. */
  checkEnv: 'YOKAI_UPDATE_CHECKS',
} as const;

/** Yokai's own releases, which its update check reads and downloads from. */
export const appUpdateConfig = {
  latest: 'https://api.github.com/repos/sdawn29/yokai/releases/latest',
  repository: 'https://github.com/sdawn29/yokai',
  /** What a copy built without a version tag calls itself. */
  unreleased: '0.0.0',
  checkMs: 15_000,
  answerBytes: 1024 * 1024,
  /** A download with nothing arriving for this long has stopped. */
  stalledMs: 60_000,
  progressMs: 250,
  /** Unpacking the app and checking its signature. */
  prepareMs: 5 * 60_000,
  checkEveryMs: 24 * 60 * 60 * 1000,
} as const;

/** Local model servers are apps the person downloads; Yokai does not install them. */
export const downloadPages = {
  ollama: 'https://ollama.com/download',
  lmstudio: 'https://lmstudio.ai/download',
} as const;
