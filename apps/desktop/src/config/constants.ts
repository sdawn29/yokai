export const workbenchScheme = 'yokai';
export const workbenchHost = 'workbench';
export const workbenchOrigin = `${workbenchScheme}://${workbenchHost}`;
export const workbenchUrl = `${workbenchOrigin}/index.html`;
export const mockAgentConfig = { chunkDelayMs: 400, approvalTimeoutMs: 60_000 } as const;
export const projectStorage = {
  location: ['workbench', 'projects.json'],
  pathLength: 4096,
  fileBytes: 1024 * 1024,
} as const;

export const desktopLimits = {
  rendererOperations: 32,
  snapshotDelayMs: 25,
  hostCallMs: 5000,
  hostDisposalMs: 750,
} as const;

/** Hash routing changes the location within the trusted document. */
export function isWorkbenchDocument(url: string | undefined): boolean {
  return url?.split('#', 1)[0] === workbenchUrl;
}

export const cursorAcp = {
  executableEnv: 'YOKAI_CURSOR_AGENT',
  defaultExecutable: ['.local', 'bin', 'cursor-agent'],
  environment: ['PATH', 'HOME', 'USERPROFILE', 'SystemRoot', 'TMPDIR', 'TMP', 'TEMP', 'LANG', 'LC_ALL'],
  args: ['acp'],
  maxMessageBytes: 256 * 1024,
  setupMs: 15_000,
  promptMs: 180_000,
  cancelGraceMs: 2_000,
  killGraceMs: 1_000,
} as const;
