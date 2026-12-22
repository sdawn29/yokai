import { useEffect, useRef, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { flatBlocks } from '@yokai/workbench-contract';
import type { ViewActionRef, ViewBlock, ViewOutcome, WorkspaceScope } from '@yokai/workbench-contract';
import { Button, Loading, Modal, Notice } from '@yokai/ui';
import { PageLoading } from '../../../app/page-state';
import { workbenchClient } from '../../../platform/client';
import { useRunCommand } from '../../command-palette';
import { viewKeys } from '../data/view-keys';
import { viewOptions } from '../data/view-queries';
import { edit, emptyScreen, follow, payload, pendingScreen, tick } from '../screen-state';
import type { Held, ScreenState } from '../screen-state';
import { ViewBlocks } from './view-blocks';

export type Screen = ScreenState & {
  pending: boolean;
  setValue(id: string, value: string | boolean): void;
  setTicked(list: string, row: string, on: boolean): void;
  act(ref: ViewActionRef): void;
  /** Leaves a page, whether or not it has arrived. */
  back(action: string): void;
  /** The row that is filling in. */
  loading?: ViewActionRef['row'];
  spinning?: boolean;
  command(id: string): void;
  open(url: string): void;
  copy(text: string): Promise<unknown>;
};

/** What was typed into each view, kept while its page or tab is not on screen. Dialogs are not kept. */
const kept = new Map<string, Held>();

/** Input for one screen, brought up to date each time its content changes. */
function useScreenState(key: string, blocks: readonly ViewBlock[] | undefined, keep?: string) {
  const [held, setHeld] = useState<Held>(() => (keep !== undefined && kept.get(keep)) || { key, state: emptyScreen() });
  const current = held.key === key && held.blocks === blocks ? held : follow(held, key, blocks);
  if (current !== held) setHeld(current);
  useEffect(() => { if (keep !== undefined) kept.set(keep, current); }, [keep, current]);
  return [current.state, (state: ScreenState) => setHeld({ key, blocks, state })] as const;
}

/** One view: its blocks, its dialog and the actions they run. The page and the side pane both show it. */
export function ViewScreen({ viewId, scope, onOpen, onDraft }: {
  viewId: string; scope?: WorkspaceScope; onOpen(viewId: string): void;
  /** Where text from the view goes, for the person to send. Only beside a message box. */
  onDraft?(text: string): void;
}) {
  const cache = useQueryClient();
  const view = useQuery(viewOptions(viewId, true, scope));
  const command = useRunCommand();
  const place = `${viewId} ${JSON.stringify(scope ?? null)}`;
  const [input, setInput] = useScreenState(place, view.data?.blocks, place);
  const [dialog, setDialog] = useState<NonNullable<ViewOutcome['dialog']>>();
  // A closed dialog, or one with another title, starts empty.
  const [dialogInput, setDialogInput] = useScreenState(dialog?.title ?? '', dialog?.blocks);
  const operation = useRef<AbortController | undefined>(undefined);
  useEffect(() => () => operation.current?.abort(), [viewId]);
  /** What was pressed on the view, and what it showed then. */
  const [waited, setWaited] = useState<{ place: string; ref: ViewActionRef; values: ScreenState['values']; from: readonly ViewBlock[] }>();
  /** The list a page was opened from, so Back shows it at once. */
  const [behind, setBehind] = useState<{ place: string; blocks: readonly ViewBlock[] }>();

  const action = useMutation({
    mutationFn: ({ request, signal }: { request: Parameters<typeof workbenchClient.views.act>[1]; signal: AbortSignal }) =>
      workbenchClient.views.act(viewId, request, { scope, signal }),
    onSuccess: (outcome) => {
      if (outcome.dialog) setDialog(outcome.dialog);
      else if (outcome.close) setDialog(undefined);
      if (outcome.open) onOpen(outcome.open);
      if (outcome.draft) onDraft?.(outcome.draft);
    },
    // A failed or cancelled action may have changed something before it stopped.
    // Returned, so the action counts as running until the screen is drawn again.
    onSettled: () => cache.invalidateQueries({ queryKey: viewKeys.detail(viewId) }),
  });

  /** A second press while one runs is ignored, not queued. */
  function start(run: (signal: AbortSignal, done: () => void) => void) {
    if (operation.current) return;
    const controller = new AbortController();
    operation.current = controller;
    run(controller.signal, () => { operation.current = undefined; });
  }

  const waiting = action.isPending && waited?.place === place
    ? pendingScreen(waited.from, waited.ref, waited.values, behind?.place === place ? behind.blocks : undefined) : undefined;

  function screen(blocks: readonly ViewBlock[], revision: number, inDialog: boolean): Screen {
    const state = inDialog ? dialogInput : input;
    const set = inDialog ? setDialogInput : setInput;
    const send = (ref: ViewActionRef, next: ScreenState) => start((signal, done) => {
      command.reset();
      if (!inDialog) {
        setWaited({ place, ref, values: next.values, from: blocks });
        if (pendingScreen(blocks, ref, next.values)?.leave) setBehind({ place, blocks });
      }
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
      back(id) {
        if (!action.isPending) return send({ action: id }, state);
        // Stop what is on its way, then say Back from the screen that was pressed.
        const leave = waiting?.leave ?? { action: id };
        operation.current?.abort();
        operation.current = undefined;
        void cache.cancelQueries({ queryKey: viewKeys.detail(viewId) }).then(() => send(leave, state));
      },
      loading: waiting?.row,
      spinning: waiting?.spinning,
      open: (url) => void workbenchClient.agents.openReplyLink(url),
      copy: (text) => workbenchClient.agents.copyReplyCode(text),
      command: (id) => start((signal, done) => {
        action.reset();
        command.mutate({ id, signal }, { onSettled: done });
      }),
    };
  }

  const message = action.data?.message ?? command.data?.message;
  const failure = action.error ?? command.error;
  const status = <>
    {(action.isPending || command.isPending) && !waiting && <>
      <Loading>Loading</Loading>
      <Button variant="secondary" onClick={() => {
        operation.current?.abort();
        void cache.cancelQueries({ queryKey: viewKeys.detail(viewId) });
      }}>Cancel</Button>
    </>}
    {message && <p role="status" className="text-ui">{message}</p>}
    {failure && <Notice title="The action failed">{failure.message}</Notice>}
  </>;

  const unloaded = view.error && <Notice title="The view could not be loaded"
    actions={<Button variant="secondary" onClick={() => void view.refetch()}>Try again</Button>}>{view.error.message}</Notice>;
  // A failed redraw keeps what is on screen.
  if (!view.data) return unloaded || <PageLoading>Loading view</PageLoading>;
  return <>
    {unloaded}
    <ViewBlocks blocks={waiting?.blocks ?? view.data.blocks}
      screen={screen(waited && waiting ? waited.from : view.data.blocks, view.data.revision, false)} />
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
