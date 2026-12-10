import { workspacePaneWidth } from '@yokai/workbench-contract';

export const paths = {
  home: '/',
  extensions: '/extensions',
  extension: '/extensions/$extensionId',
  tools: '/tools',
  settings: '/settings',
  tool: '/tools/$toolId',
  view: '/views/$viewId',
} as const;

export const workspace = { name: 'Yokai workspace', initialSession: 'release' } as const;
export const sampleExtension = { id: 'example.hello', viewId: 'example.hello.panel' } as const;
export const previewHttp = { timeoutMs: 5000, snapshotPath: 'fixtures/workbench.json', viewPath: 'fixtures/hello-view.json' } as const;
export const inputLimits = { sampleMessage: 500, toolJson: 32768 } as const;
export const shortcuts = { command: 'k', alternateCommand: 'p' } as const;
export const agentModelCacheMs = 5 * 60_000;

export const layoutStorageKey = 'yokai:layout';

export const sidebarLayout = {
  dockRightAt: 960,
  workspaceMin: 360,
  activityRailWidth: 44,
  collapsedToolbarWidth: 176,
  keyboardStep: 16,
  left: { min: 170, max: 400, defaultShare: 0.18, defaultMax: 224 },
  right: { ...workspacePaneWidth, defaultShare: 0.22, defaultMax: 288 },
} as const;
