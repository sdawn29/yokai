import { workspacePaneWidth } from '@yokai/workbench-contract';

export const paths = {
  home: '/',
  extensions: '/extensions',
  extension: '/extensions/$extensionId',
  settings: '/settings',
  view: '/views/$viewId',
} as const;

export const workspace = { name: 'Yokai workspace', initialSession: 'release' } as const;
export const sampleExtension = { id: 'example.hello', viewId: 'example.hello.panel' } as const;
export const previewHttp = { timeoutMs: 5000, snapshotPath: 'fixtures/workbench.json', viewPath: 'fixtures/hello-view.json' } as const;
export const extensionTabs = ['tools', 'views', 'access', 'logs'] as const;
export type ExtensionTab = typeof extensionTabs[number];
export const inputLimits = { sampleMessage: 500, toolJson: 32768 } as const;
export const shortcutStorageKey = 'yokai:shortcuts';
export const agentModelCacheMs = 5 * 60_000;

export const layoutStorageKey = 'yokai:layout';

/** The widths the sidebar options offer. */
export const sidebarWidthChoices = { narrow: 208, regular: 232, wide: 288 } as const;

/** Narrower than this the sidebar and the pane each take the screen to themselves. */
export const phoneQuery = '(max-width: 39.999rem)';

export const sidebarLayout = {
  dockRightAt: 960,
  workspaceMin: 360,
  collapsedToolbarWidth: 80,
  keyboardStep: 16,
  left: { min: 208, max: 400, defaultShare: 0.18, defaultMax: 232 },
  right: { ...workspacePaneWidth, defaultShare: 0.22, defaultMax: 288 },
} as const;
