export const workbenchScheme = 'yokai';
export const workbenchHost = 'workbench';
export const workbenchOrigin = `${workbenchScheme}://${workbenchHost}`;
export const workbenchUrl = `${workbenchOrigin}/index.html`;
export const mockAgentConfig = { chunkDelayMs: 400 } as const;
export const agentApprovalConfig = { timeoutMs: 10 * 60_000 } as const;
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
  snapshotDelayMs: 25,
  hostCallMs: 5000,
  credentialToolMs: 12_000,
  credentialToolCalls: 3,
  hostDisposalMs: 750,
} as const;

/** Hash routing changes the location within the trusted document. */
export function isWorkbenchDocument(url: string | undefined): boolean {
  return url?.split('#', 1)[0] === workbenchUrl;
}

export const acpLimits = {
  environment: ['PATH', 'HOME', 'USERPROFILE', 'SystemRoot', 'TMPDIR', 'TMP', 'TEMP', 'LANG', 'LC_ALL'],
  maxMessageBytes: 4 * 1024 * 1024,
  setupMs: 15_000,
  /** How long a new session has to say which commands it offers. */
  commandsMs: 5_000,
  promptMs: 180_000,
  cancelGraceMs: 2_000,
  killGraceMs: 1_000,
} as const;

export const cursorAcp = {
  executableEnv: 'YOKAI_CURSOR_AGENT',
  defaultExecutable: ['.local', 'bin', 'cursor-agent'],
  args: ['acp'],
  modelCatalogArgs: ['--list-models'],
  modelFlag: '--model',
  additionalRootFlag: '--add-dir',
} as const;

export const claudeAcp = {
  executableEnv: 'YOKAI_CLAUDE_ACP',
  defaultExecutable: ['.local', 'bin', 'claude-agent-acp'],
} as const;

export const codexAcp = {
  executableEnv: 'YOKAI_CODEX_ACP',
  defaultExecutable: ['.local', 'bin', 'codex-acp'],
  initialMode: 'read-only',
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

export const agentToolLimits = {
  toolCalls: 4,
  tools: 16,
  toolSchemaBytes: 4_096,
  toolResultBytes: 4_096,
} as const;

export const nativeLimits = {
  ...agentToolLimits,
  host: '127.0.0.1',
  capabilityTimeoutMs: 5_000,
  responseBytes: 1_048_576,
  outputTokens: 2_048,
  turnTimeoutMs: 180_000,
  rounds: 4,
  historyTurns: 8,
  historyChars: 16_384,
  requestBytes: 131_072,
} as const;

export const settingsStorage = {
  location: ['workbench', 'settings.json'],
  fileBytes: 96 * 1024,
} as const;

export const externalProviderConfig = { cursor: cursorAcp, codex: codexAcp, claude: claudeAcp } as const;
export const localProviderConfig = { ollama: ollamaConfig, lmstudio: lmStudioConfig } as const;

/** Everything Yokai can install or point to. The renderer only names a step. */
export const setupConfig = {
  prefix: '.local',
  fallbackDirectories: ['/opt/homebrew/bin', '/usr/local/bin'],
  environment: [...acpLimits.environment, 'HTTP_PROXY', 'HTTPS_PROXY', 'NO_PROXY', 'http_proxy', 'https_proxy', 'no_proxy', 'NODE_EXTRA_CA_CERTS'],
  packages: {
    codexAcp: { name: '@agentclientprotocol/codex-acp', version: '2.13.0', executable: 'codex-acp' },
    codexCli: { name: '@openai/codex', version: '0.177.1', executable: 'codex' },
    claudeAcp: { name: '@agentclientprotocol/claude-agent-acp', version: '0.116.0', executable: 'claude-agent-acp' },
  },
  claudeCliCommand: 'curl -fsSL https://claude.ai/install.sh | bash',
  ollamaModel: 'qwen3:4b',
  installMs: 600_000,
  stalledMs: 120_000,
  probeMs: 1_000,
} as const;

export const setupGuides = {
  cursorCli: 'https://cursor.com/cli',
  codexAcp: 'https://github.com/agentclientprotocol/codex-acp/tree/v2.13.0#installation',
  codexCli: 'https://github.com/openai/codex',
  codexLogin: 'https://developers.openai.com/codex/auth',
  claudeAcp: 'https://github.com/agentclientprotocol/claude-agent-acp/tree/v0.116.0',
  claudeCli: 'https://code.claude.com/docs/en/setup',
  claudeLogin: 'https://code.claude.com/docs/en/cli-reference',
  ollamaApp: 'https://ollama.com/download',
  ollamaModel: 'https://ollama.com/library/qwen3',
  lmStudioApp: 'https://lmstudio.ai/docs/developer/core/server',
} as const;
