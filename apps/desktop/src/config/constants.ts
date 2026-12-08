export const workbenchScheme = 'yokai';
export const workbenchHost = 'workbench';
export const workbenchOrigin = `${workbenchScheme}://${workbenchHost}`;
export const workbenchUrl = `${workbenchOrigin}/index.html`;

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
