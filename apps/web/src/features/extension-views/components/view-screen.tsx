import { useEffect, useRef, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { flatBlocks } from '@yokai/workbench-contract';
import type { ViewActionRef, ViewBlock, ViewOutcome, WorkspaceScope } from '@yokai/workbench-contract';
import { Button, Modal, Notice } from '@yokai/ui';
import { PageLoading } from '../../../app/page-state';
import { workbenchClient } from '../../../platform/client';
import { useRunCommand } from '../../command-palette';
import { viewKeys } from '../data/view-keys';
import { viewOptions } from '../data/view-queries';
import { edit, emptyScreen, payload, receive, tick } from '../screen-state';
import type { ScreenState } from '../screen-state';
import { ViewBlocks } from './view-blocks';

export type Screen = ScreenState & {
  pending: boolean;
  setValue(id: string, value: string | boolean): void;
  setTicked(list: string, row: string, on: boolean): void;
  act(ref: ViewActionRef): void;
  command(id: string): void;
};

/** Input for one screen, brought up to date each time its content changes. */
function useScreenState(blocks: readonly ViewBlock[] | undefined) {
  const [held, setHeld] = useState<{ blocks?: readonly ViewBlock[]; state: ScreenState }>({ state: emptyScreen() });
  if (held.blocks !== blocks) setHeld({ blocks, state: blocks ? receive(held.state, blocks) : emptyScreen() });
  return [held.state, (state: ScreenState) => setHeld({ blocks, state })] as const;
}

/** One view: its blocks, its dialog and the actions they run. The page and the side pane both show it. */
export function ViewScreen({ viewId, scope, onOpen }: { viewId: string; scope?: WorkspaceScope; onOpen(viewId: string): void }) {
  const cache = useQueryClient();
  const view = useQuery(viewOptions(viewId, true, scope));
  const command = useRunCommand();
  const [input, setInput] = useScreenState(view.data?.blocks);
  const [dialog, setDialog] = useState<NonNullable<ViewOutcome['dialog']>>();
  // A closed dialog has no blocks, so what was typed in it is forgotten.
  const [dialogInput, setDialogInput] = useScreenState(dialog?.blocks);
  const operation = useRef<AbortController | undefined>(undefined);
  useEffect(() => () => operation.current?.abort(), [viewId]);

  const action = useMutation({
    mutationFn: ({ request, signal }: { request: Parameters<typeof workbenchClient.views.act>[1]; signal: AbortSignal }) =>
      workbenchClient.views.act(viewId, request, { scope, signal }),
    onSuccess: (outcome) => {
      if (outcome.dialog) setDialog(outcome.dialog);
      else if (outcome.close) setDialog(undefined);
      if (outcome.open) onOpen(outcome.open);
      void cache.invalidateQueries({ queryKey: viewKeys.detail(viewId) });
    },
  });

  /** A second press while one runs is ignored, not queued. */
  function start(run: (signal: AbortSignal, done: () => void) => void) {
    if (operation.current) return;
    const controller = new AbortController();
    operation.current = controller;
    run(controller.signal, () => { operation.current = undefined; });
  }

  function screen(blocks: readonly ViewBlock[], revision: number, inDialog: boolean): Screen {
    const state = inDialog ? dialogInput : input;
    const set = inDialog ? setDialogInput : setInput;
    const send = (ref: ViewActionRef, next: ScreenState) => start((signal, done) => {
      command.reset();
      action.mutate({ request: { ref, dialog: inDialog, revision, ...payload(next) }, signal }, { onSettled: done });
    });
    return {
      ...state,
      pending: action.isPending || command.isPending || workbenchClient.mode !== 'desktop',
      setValue(id, value) {
        const next = edit(state, id, value);
        set(next);
        if (flatBlocks(blocks).some((block) => block.type === 'field' && block.id === id && block.changes)) send({ action: id }, next);
      },
      setTicked: (list, row, on) => set(tick(state, list, row, on)),
      act: (ref) => send(ref, state),
      command: (id) => start((signal, done) => {
        action.reset();
        command.mutate({ id, signal }, { onSettled: done });
      }),
    };
  }

  const message = action.data?.message ?? command.data?.message;
  const failure = action.error ?? command.error;
  const status = <>
    {(action.isPending || command.isPending) && <Button variant="secondary" onClick={() => operation.current?.abort()}>Cancel</Button>}
    {message && <p role="status" className="text-ui">{message}</p>}
    {failure && <Notice title="The action failed">{failure.message}</Notice>}
  </>;

  const unloaded = view.error && <Notice title="The view could not be loaded"
    actions={<Button variant="secondary" onClick={() => void view.refetch()}>Try again</Button>}>{view.error.message}</Notice>;
  // A failed redraw keeps what is on screen.
  if (!view.data) return unloaded || <PageLoading>Loading view</PageLoading>;
  return <>
    {unloaded}
    <ViewBlocks blocks={view.data.blocks} screen={screen(view.data.blocks, view.data.revision, false)} />
    {workbenchClient.mode !== 'desktop' && <p className="text-xs text-subtle">Open Yokai desktop to run this view's commands.</p>}
    {!dialog && status}
    <Modal open={Boolean(dialog)} onOpenChange={(open) => { if (!open) setDialog(undefined); }} title={dialog?.title ?? ''}>
      {dialog && <div className="mt-3 grid gap-3 [&>button]:w-fit">
        <ViewBlocks blocks={dialog.blocks} screen={screen(dialog.blocks, dialog.revision, true)} />
        {status}
      </div>}
    </Modal>
  </>;
}
