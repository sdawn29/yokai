import axios from 'axios';
import { viewContent, workbenchSnapshotSchema, YokaiError } from '@yokai/workbench-contract';
import { previewHttp, sampleExtension } from '../config/constants';
import { webEnv } from '../config/env';
import type { RequestOptions, WorkbenchClient } from './contracts';

const http = axios.create({
  baseURL: webEnv.baseUrl,
  timeout: previewHttp.timeoutMs,
  headers: { Accept: 'application/json' },
});

async function getSnapshot({ signal }: RequestOptions = {}) {
  try {
    const { data } = await http.get<unknown>(previewHttp.snapshotPath, { signal });
    const parsed = workbenchSnapshotSchema.safeParse(data);
    if (!parsed.success) throw new YokaiError('INVALID_OUTPUT', 'Invalid browser preview fixture');
    return parsed.data;
  } catch (error) {
    if (axios.isCancel(error) || error instanceof YokaiError) throw error;
    throw new YokaiError('INTERNAL', 'Could not load browser preview data');
  }
}

async function desktopOnly(): Promise<never> {
  throw new YokaiError('FORBIDDEN', 'Open Yokai desktop to use this feature');
}

export const browserClient: WorkbenchClient = {
  mode: 'preview',
  projects: { list: async () => [], pickFolders: desktopOnly, add: desktopOnly, remove: desktopOnly },
  agents: {
    getSnapshot: async () => ({ revision: 0, sessions: [], cursorAvailable: false }),
    subscribe: () => () => {},
    create: desktopOnly, send: desktopOnly, stop: desktopOnly, answer: desktopOnly,
  },
  workbench: { getSnapshot, subscribe: () => () => {} },
  extensions: { addFolder: desktopOnly, addExample: desktopOnly, setEnabled: desktopOnly },
  views: { get: async (id, { signal } = {}) => {
    if (id !== sampleExtension.viewId) throw new YokaiError('NOT_FOUND', 'Preview view unavailable');
    const { data } = await http.get<unknown>(previewHttp.viewPath, { signal });
    return viewContent.parse(data);
  } },
  commands: { run: desktopOnly },
  tools: { run: desktopOnly },
};
