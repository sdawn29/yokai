import { useEffect } from 'react';
import type { ReactNode } from 'react';
import type { AppUpdate } from '@yokai/workbench-contract';
import { ArrowUpIcon, Button, CopyButton, GlobeIcon, IconButton, Modal, Notice, PlainButton, RestartIcon, RetryIcon, Spinner, Tooltip } from '@yokai/ui';
import { workbenchClient } from '../../../platform/client';
import { MarkdownReply } from '../../sessions';
import { useAppUpdate, useAppUpdateAction, useAppUpdateDialog } from '../data/app-update';
import { checkedText } from '../model/checked-text';
import type { SettingRow } from './rows';

const megabytes = (bytes: number) => Math.round(bytes / 1e6);
const received = ({ received = 0, release }: AppUpdate) => `${megabytes(received)} of ${megabytes(release?.bytes ?? 0)} MB`;

const byHand = {
  place: 'Yokai can only update itself from the Applications folder. Move it there and open it again.',
  access: 'Your account may not change Yokai where it is installed. Download the new version and replace it.',
  release: 'This version has no update for this Mac. Look at the download page.',
} as const;

/** What stands in the way, or went wrong. */
function UpdateNotice({ update: { release, failure }, form }: { update: AppUpdate; form: 'block' | 'line' }) {
  if (failure) return <Notice form={form}>{failure.message}</Notice>;
  return release?.manual && <Notice form={form} tone="caution">{byHand[release.manual]}</Notice>;
}

/** The running version in Settings, with the update's state and what can be done about it. */
export function useVersionRow(version?: string): SettingRow {
  const update = useAppUpdate();
  const action = useAppUpdateAction();
  const setOpen = useAppUpdateDialog((state) => state.setOpen);
  const running = update?.version ?? version;
  const { text, control } = update ? shown(update) : { text: undefined, control: undefined };

  function shown(update: AppUpdate): { text: ReactNode; control?: ReactNode } {
    const { step, release, failure } = update;
    const run = action.mutate;
    const page = <IconButton label="Release notes" onClick={() => run('openReleasePage')}><GlobeIcon size={16} /></IconButton>;
    if (step === 'unsupported') return { text: 'Built from source. Only released copies update themselves.' };
    if (step === 'checking') return { text: 'Checking for updates', control: <Button variant="secondary" disabled><Spinner />Checking</Button> };
    if (!release) return { text: `${failure || update.checkedAt === undefined ? '' : 'Up to date. '}${checkedText(update.checkedAt)}`,
      control: <Button variant="secondary" onClick={() => run('checkAppUpdate')}><RetryIcon size={16} />Check for updates</Button> };
    if (step === 'downloading') return { text: <span className="tabular-nums">Downloading {release.version}, {received(update)}</span>,
      control: <Button variant="secondary" onClick={() => run('cancelAppUpdate')}>Cancel</Button> };
    if (step === 'preparing') return { text: `Checking the signature of ${release.version}`, control: <Button variant="secondary" disabled><Spinner />Preparing</Button> };
    if (step === 'ready') return { text: `${release.version} is ready. It also installs when you quit.`,
      control: <>{page}<Button variant="primary" onClick={() => run('restartToUpdate')}><RestartIcon size={16} />Restart</Button></> };
    return { text: `${release.version} is available${release.bytes ? `, ${megabytes(release.bytes)} MB` : ''}.`,
      control: release.manual ? <Button variant="secondary" onClick={() => run('openReleasePage')}><GlobeIcon size={16} />Open download page</Button>
        : failure?.during === 'update' ? <>{page}<Button variant="secondary" onClick={() => run('startAppUpdate')}><RetryIcon size={16} />Try again</Button></>
        : <>{page}<Button variant="primary" onClick={() => setOpen(true)}><ArrowUpIcon size={16} />Update</Button></> };
  }

  return {
    id: 'version', label: running ? `Yokai ${running}` : 'Web preview', words: 'version check for updates',
    description: text && <span role="status">{text}</span>,
    control: running && <>{control}<CopyButton label="Copy version" onCopy={() => workbenchClient.agents.copyReplyCode(running)} /></>,
    below: action.error ? <Notice form="line">{action.error.message}</Notice>
      : (update?.failure || update?.release?.manual) && <UpdateNotice update={update} form="line" />,
  };
}

/** Beside Yokai's name in the sidebar, only while a newer version is out. */
export function AppUpdateChip() {
  const update = useAppUpdate();
  const setOpen = useAppUpdateDialog((state) => state.setOpen);
  if (!update?.release) return null;
  const { step, release } = update;
  const percent = `${Math.floor((update.received ?? 0) / (release.bytes ?? 1) * 100)}%`;
  const [icon, text, label] = step === 'downloading' ? [<Spinner key="icon" />, percent, `Downloading Yokai ${release.version}, ${percent}`]
    : step === 'preparing' ? [<Spinner key="icon" />, 'Update', `Preparing Yokai ${release.version}`]
    : step === 'ready' ? [<RestartIcon key="icon" size={12} />, 'Restart', `Restart to update to Yokai ${release.version}`]
    : [<ArrowUpIcon key="icon" size={12} />, 'Update', `Update to Yokai ${release.version}`];
  return <Tooltip text={label} side="top"><PlainButton aria-label={label} aria-haspopup="dialog" onClick={() => setOpen(true)}
    className="ui-press me-auto flex h-5.5 shrink-0 items-center gap-1 rounded-control border-0 bg-info-soft px-2 text-xs font-semibold tabular-nums text-info">{icon}{text}</PlainButton></Tooltip>;
}

/** What the new version brings, then the update to its end. Drawn by the frame, so it survives leaving a page. */
export function AppUpdateDialog() {
  const update = useAppUpdate();
  const { open, setOpen } = useAppUpdateDialog();
  const action = useAppUpdateAction();
  const release = update?.release;
  const close = () => { action.reset(); setOpen(false); };
  // A later check may find the release withdrawn.
  useEffect(() => { if (open && update && !release) setOpen(false); }, [open, update, release, setOpen]);
  if (!update || !release) return null;
  const { step, failure } = update;
  const busy = step === 'downloading' || step === 'preparing';
  const run = action.mutate;

  return <Modal open={open} onOpenChange={(next) => { if (!next) close(); }} title={`Yokai ${release.version}`} initialFocus="#close-app-update">
    <div className="grid gap-4 pt-2">
      <p className="text-xs tabular-nums text-muted">You have {update.version}.{release.bytes ? ` The download is ${megabytes(release.bytes)} MB.` : ''}</p>
      {release.notes && <section className="grid min-w-0 gap-2" aria-labelledby="app-update-notes">
        <h3 id="app-update-notes" className="text-ui font-semibold">What’s new</h3>
        <div role="region" tabIndex={0} aria-labelledby="app-update-notes" className="max-h-72 min-w-0 overflow-y-auto overscroll-contain"><MarkdownReply text={release.notes} /></div>
      </section>}
      {action.error ? <Notice>{action.error.message}</Notice> : <UpdateNotice update={update} form="block" />}
      <div className="flex min-h-control flex-wrap items-center justify-end gap-2">
        <span role="status" className="me-auto flex items-center gap-2 text-xs tabular-nums text-muted">
          {step === 'downloading' && <><Spinner />{received(update)}</>}
          {step === 'preparing' && <><Spinner />Checking the signature</>}
          {step === 'ready' && 'Also installs when you quit'}
        </span>
        {step === 'downloading' && <Button variant="secondary" onClick={() => run('cancelAppUpdate')}>Cancel download</Button>}
        <Button id="close-app-update" variant="secondary" onClick={close}>{busy ? 'Close' : 'Later'}</Button>
        {step === 'ready' ? <Button variant="primary" onClick={() => run('restartToUpdate')}>Restart</Button>
          : release.manual ? <Button variant="primary" onClick={() => run('openReleasePage')}>Open download page</Button>
          : !busy && <Button variant="primary" disabled={step === 'checking'} onClick={() => run('startAppUpdate')}>{failure?.during === 'update' ? 'Try again' : 'Update'}</Button>}
      </div>
    </div>
  </Modal>;
}
