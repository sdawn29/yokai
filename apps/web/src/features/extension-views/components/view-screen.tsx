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
import { ViewBlocks } from './view-blocks';

export type Input = { values: Record<string, string | boolean>; ticked: Record<string, string[]> };
export type Screen = Input & {
  pending: boolean;
  setValue(id: string, value: string | boolean): void;
  setTicked(list: string, rows: string[]): void;
  act(ref: ViewActionRef): void;
  command(id: string): void;
};

/** Every field and ticked row on screen, as the person left them. */
function payload(blocks: readonly ViewBlock[], { values, ticked }: Input) {
  const all = flatBlocks(blocks);
  return {
    values: Object.fromEntries(all.flatMap((block) => block.type === 'field' ? [[block.id, values[block.id] ?? block.value]] : [])),
    selected: Object.fromEntries(all.flatMap((block) => block.type === 'list' && block.selectable ? [[block.id,
      block.rows.filter((row) => ticked[block.id]?.includes(row.id) ?? row.selected).map((row) => row.id)]] : [])),
  };
}

const empty: Input = { values: {}, ticked: {} };

/** One view: its blocks, its dialog and the actions they run. The page and the side pane both show it. */
export function ViewScreen({ viewId, scope, onOpen }: { viewId: string; scope?: WorkspaceScope; onOpen(viewId: string): void }) {
  const cache = useQueryClient();
  const view = useQuery(viewOptions(viewId, true, scope));
  const command = useRunCommand();
  const [input, setInput] = useState(empty);
  const [dialog, setDialog] = useState<NonNullable<ViewOutcome['dialog']>>();
  const [dialogInput, setDialogInput] = useState(empty);
  const operation = useRef<AbortController | undefined>(undefined);
  useEffect(() => () => operation.current?.abort(), [viewId]);

  const action = useMutation({
    mutationFn: ({ request, signal }: { request: Parameters<typeof workbenchClient.views.act>[1]; signal: AbortSignal }) =>
      workbenchClient.views.act(viewId, request, { scope, signal }),
    onSuccess: (outcome) => {
      if (outcome.dialog) {
        setDialog(outcome.dialog);
        setDialogInput(empty);
      } else if (outcome.close) setDialog(undefined);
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
    const send = (ref: ViewActionRef, next: Input) => start((signal, done) => {
      command.reset();
      action.mutate({ request: { ref, dialog: inDialog, revision, ...payload(blocks, next) }, signal }, { onSettled: done });
    });
    return {
      ...state,
      pending: action.isPending || command.isPending || workbenchClient.mode !== 'desktop',
      setValue(id, value) {
        const next = { ...state, values: { ...state.values, [id]: value } };
        set(next);
        if (flatBlocks(blocks).some((block) => block.type === 'field' && block.id === id && block.changes)) send({ action: id }, next);
      },
      setTicked: (list, rows) => set({ ...state, ticked: { ...state.ticked, [list]: rows } }),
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

  if (view.isPending) return <PageLoading>Loading view</PageLoading>;
  if (view.error) {
    return <Notice title="The view could not be loaded"
      actions={<Button variant="secondary" onClick={() => void view.refetch()}>Try again</Button>}>{view.error.message}</Notice>;
  }
  return <>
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
