import { agentProviderNames } from '@yokai/workbench-contract';
import { ArrowUpIcon, Button, Modal, StatusLabel, Tooltip } from '@yokai/ui';
import { usePreferences } from '../../../app/preferences';
import { AgentLogo } from '../../sessions';
import { useProviderUpdates, useSetup, useSetupAction } from '../data/settings-queries';
import { useUpdatesDialog } from '../data/updates-dialog';

/** The rail button that appears while updates are waiting, and the dialog it opens. */
export function ProviderUpdatesNotice() {
  const { notifyUpdates } = usePreferences();
  const updates = useProviderUpdates().data?.updates ?? [];
  const review = useUpdatesDialog((state) => state.review);
  const count = updates.length;
  const label = count === 1 ? '1 provider update' : `${count} provider updates`;

  return <>
    {notifyUpdates && count > 0 && <Tooltip text={label} side="right">
      <button type="button" aria-label={label} aria-haspopup="dialog" onClick={() => review(updates)}
        className="section-nav-link relative bg-info-soft! text-info!">
        <ArrowUpIcon size={16} />
        <span aria-hidden="true" className="absolute -end-0.5 -top-0.5 grid h-3.5 min-w-3.5 place-items-center rounded-sm bg-info px-0.5 text-[0.625rem] font-semibold tabular-nums text-canvas">{count}</span>
      </button>
    </Tooltip>}
    <UpdatesDialog />
  </>;
}

function UpdatesDialog() {
  const { reviewing, close } = useUpdatesDialog();
  const open = reviewing.length > 0;
  const setup = useSetup(open).data;
  const action = useSetupAction();
  const cancel = useSetupAction();

  const rows = reviewing.map((update) => {
    const state = setup?.providers.find(({ provider }) => provider === update.provider);
    const running = setup?.job?.kind === 'update' && setup.job.provider === update.provider;
    const queued = Boolean(setup?.job?.queued.includes(update.provider));
    const failure = setup?.failures.find((entry) => entry.provider === update.provider && entry.kind === 'update');
    const updated = !running && !queued && !failure && state?.version !== undefined && state.version !== update.version;
    return { ...update, running, queued, failure, updated };
  });
  const waiting = rows.filter((row) => !row.running && !row.queued && !row.updated).map(({ provider }) => provider);
  const busy = Boolean(setup?.job) || action.isPending;

  return <Modal open={open} onOpenChange={(next) => { if (!next) { action.reset(); close(); } }} initialFocus="#close-updates"
    title={reviewing.length === 1 ? `Update ${agentProviderNames[reviewing[0]!.provider]}` : 'Provider updates'}>
    <div className="grid gap-4 pt-2">
      <p className="text-ui text-muted">Nothing is installed until you choose Update. Yokai runs each command with your account’s access.</p>
      {action.error && <p role="alert" className="text-ui text-danger">{action.error.message}</p>}
      <ul className="ui-list">
        {rows.map(({ provider, version, latest, command, running, queued, failure, updated }) => <li key={provider} className="ui-row block p-3">
          <div className="flex items-center gap-3">
            <AgentLogo provider={provider} size={18} />
            <div className="grid min-w-0 flex-1">
              <span className="text-ui font-medium">{agentProviderNames[provider]}</span>
              <span className="text-xs tabular-nums text-muted">{version} <span aria-label="to" className="text-subtle">→</span> {latest}</span>
            </div>
            {running ? <StatusLabel indicator="running">Updating…</StatusLabel>
              : queued ? <StatusLabel indicator="off">Waiting</StatusLabel>
              : updated ? <StatusLabel indicator="on">Updated</StatusLabel>
              : <>
                {failure && <StatusLabel indicator="failed">Failed</StatusLabel>}
                {reviewing.length > 1 && <Button variant="secondary" disabled={busy} aria-label={`Update ${agentProviderNames[provider]}`}
                  onClick={() => action.mutate({ kind: 'update', providers: [provider] })}>{failure ? 'Try again' : 'Update'}</Button>}
              </>}
          </div>
          {failure && <p role="alert" className="mt-2 text-xs text-danger">{failure.message}</p>}
          {!updated && <code className="ui-inset mt-2 block px-2.5 py-2 font-mono wrap-anywhere text-muted">{command}</code>}
        </li>)}
      </ul>
      <div className="flex justify-end gap-2">
        {setup?.job?.kind === 'update' && <Button variant="secondary" onClick={() => cancel.mutate({ kind: 'cancel' })}>Cancel update</Button>}
        <Button id="close-updates" variant="ghost" onClick={() => { action.reset(); close(); }}>{waiting.length > 0 ? 'Later' : 'Close'}</Button>
        {waiting.length > 0 && <Button variant="primary" disabled={busy}
          onClick={() => action.mutate({ kind: 'update', providers: waiting })}>{reviewing.length === 1 ? 'Update' : 'Update all'}</Button>}
      </div>
    </div>
  </Modal>;
}
