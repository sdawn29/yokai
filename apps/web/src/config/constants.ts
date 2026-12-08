export const paths = {
  home: '/',
  extensions: '/extensions',
  extension: '/extensions/$extensionId',
  tools: '/tools',
  tool: '/tools/$toolId',
  view: '/views/$viewId',
} as const;

export const workspace = { name: 'Yokai workspace', initialSession: 'release' } as const;
export const sampleExtension = { id: 'example.hello', viewId: 'example.hello.panel' } as const;
export const previewHttp = { timeoutMs: 5000, snapshotPath: 'fixtures/workbench.json', viewPath: 'fixtures/hello-view.json' } as const;
export const inputLimits = { sampleMessage: 500, toolJson: 32768 } as const;
export const shortcuts = { command: 'k', alternateCommand: 'p' } as const;

export const sidebarLayout = {
  dockLeftAt: 768,
  dockRightAt: 960,
  workspaceMin: 360,
  collapsedLeft: 48,
  keyboardStep: 16,
  left: { min: 170, max: 400, defaultShare: 0.19, defaultMax: 248 },
  right: { min: 214, max: 480, defaultShare: 0.24, defaultMax: 330 },
} as const;
