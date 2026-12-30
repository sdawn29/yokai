import { useEffect, useRef, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import type { DevServerState, Project, WorkspaceBrowserTab } from '@yokai/workbench-contract';
import { pageClient, workbenchClient } from '../../../../platform/client';
import { attachErrors } from '../../data/attach-errors';
import { serverErrorAttachment, serverOutputAttachment } from '../../data/error-attachments';
import { usePages } from '../browser/pages';

/** The dev server of the folder a thread works in, and everything to do about it. */
export interface DevServer {
  project: Project;
  /** Nothing until one is set up. */
  command?: string;
  state: DevServerState;
  /** Other threads that use the same one. */
  shared: number;
  error?: string;
  dismissError(): void;
  /** `slot` is the page to show it in once it is ready. */
  start(slot?: WorkspaceBrowserTab): void;
  stop(): void;
  openPage(slot?: WorkspaceBrowserTab): void;
  showOutput(): void;
  /** Puts what it prints in the message, with how it ended when it failed. */
  addOutput(): void;
  edit(): void;
}

const stopped: DevServerState = { status: 'stopped' };
const originOf = (url?: string) => URL.parse(url ?? '')?.origin;

/** Undefined where a thread has none: outside a project, in the web preview and on a paired Mac. */
export function useDevServer({ sessionId, project, shared, onOpenPage, onShowOutput, onEdit }: {
  sessionId?: string; project?: Project; shared: number;
  onOpenPage?(url: string): void; onShowOutput(): void; onEdit(): void;
}): DevServer | undefined {
  const cache = useQueryClient();
  const [error, setError] = useState<string>();
  const { data: state = stopped } = useQuery({
    queryKey: ['dev-server', sessionId], enabled: Boolean(sessionId && project), staleTime: Infinity, refetchOnMount: 'always', retry: false,
    queryFn: () => workbenchClient.devServer.read(sessionId!),
  });
  useEffect(() => workbenchClient.devServer.subscribe(() => void cache.invalidateQueries({ queryKey: ['dev-server'] })), [cache]);

  // The page waiting for it, and the address it had before.
  const waiting = useRef<{ slot: WorkspaceBrowserTab; before?: string }>(undefined);
  const { status, url } = state;
  useEffect(() => {
    const { slot, before } = waiting.current ?? {};
    if (!slot || !sessionId || status === 'starting') return;
    if (status === 'running' && !url) return;
    waiting.current = undefined;
    if (!url) return;
    const page = usePages.getState().pages[`${sessionId}:${slot}`];
    const origin = originOf(page?.url);
    // What the person went on to in the meantime stays.
    if (page?.url && !page.failure && origin !== before && origin !== originOf(url)) return;
    const same = page?.url && origin === originOf(url);
    void (same ? pageClient?.call('runPage', { sessionId, slot, command: 'reload' }) : pageClient?.call('goToPage', { sessionId, slot, address: url }))
      ?.catch((problem: unknown) => setError(problem instanceof Error ? problem.message : 'Could not open the page.'));
  }, [sessionId, status, url]);

  if (!sessionId || !project) return undefined;
  const attempt = (act: () => Promise<unknown>, fallback: string) => {
    setError(undefined);
    act().catch((problem: unknown) => {
      waiting.current = undefined;
      setError(problem instanceof Error ? problem.message : fallback);
    });
  };
  return {
    project, command: project.environment?.devServer, state, shared, error, dismissError: () => setError(undefined),
    start: (slot) => {
      waiting.current = slot && { slot, before: originOf(url) };
      // Shown at once, so that the address it had is not taken for the new one.
      void cache.cancelQueries({ queryKey: ['dev-server', sessionId] });
      cache.setQueryData<DevServerState>(['dev-server', sessionId], { status: 'starting' });
      attempt(async () => {
        try {
          await workbenchClient.devServer.start(sessionId);
        } finally {
          await cache.invalidateQueries({ queryKey: ['dev-server'] });
        }
      }, 'The dev server could not be started.');
    },
    stop: () => {
      waiting.current = undefined;
      attempt(() => workbenchClient.devServer.stop(sessionId), 'The dev server could not be stopped.');
    },
    openPage: (slot) => {
      if (!url) return;
      const page = slot && usePages.getState().pages[`${sessionId}:${slot}`];
      if (slot && (!page?.url || page.failure)) attempt(async () => pageClient?.call('goToPage', { sessionId, slot, address: url }), 'Could not open the page.');
      else onOpenPage?.(url);
    },
    addOutput: () => attempt(async () => {
      const output = await workbenchClient.devServer.readOutput(sessionId);
      if (status !== 'failed' && !output) return setError('The dev server has printed nothing yet.');
      const command = project.environment?.devServer;
      setError(attachErrors(sessionId, status === 'failed' ? serverErrorAttachment(command, state.code, output) : serverOutputAttachment(command, url, output)));
    }, 'The output could not be added.'),
    showOutput: onShowOutput, edit: onEdit,
  };
}
