import { useEffect, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { PairingCode, RemoteDevice } from '@yokai/workbench-contract';
import {
  Button, CopyButton, EmptyState, GlobeIcon, IconButton, LaptopIcon, Loading, Modal, Notice, PageGroup, TrashIcon,
} from '@yokai/ui';
import { remote as paired, workbenchClient } from '../../../platform/client';
import { pairedText, timeLeft } from '../model/devices-text';
import { Machines } from './machines';
import { SettingRows, Toggle } from './rows';

const key = ['settings', 'remote-access'];
const toggleLabel = 'Allow paired devices to connect';

export function Devices() {
  const desktop = workbenchClient.mode === 'desktop';
  const cache = useQueryClient();
  // Devices are approved and last used outside this page.
  const status = useQuery({ queryKey: key, queryFn: workbenchClient.remote.status, enabled: desktop, refetchInterval: 2_000, staleTime: 0 });
  const change = useMutation({
    mutationFn: (action: () => ReturnType<typeof workbenchClient.remote.status>) => action(),
    onSuccess: (next) => cache.setQueryData(key, next),
  });
  const pairing = useMutation({ mutationFn: workbenchClient.remote.startPairing });
  /** The devices there were when the code was made. One more means it was used. */
  const [before, setBefore] = useState(0);
  const [removing, setRemoving] = useState<RemoteDevice>();

  if (!desktop) return <EmptyState title="Available in Yokai desktop" icon={<LaptopIcon size={16} />}
    description="Open the desktop app to connect other devices." />;
  if (status.isPending) return <Loading>Loading devices</Loading>;
  const remote = status.data;
  if (!remote) return <Notice title="Remote access could not be read"
    actions={<Button variant="secondary" onClick={() => { void status.refetch(); }}>Try again</Button>}>{status.error?.message}</Notice>;

  const turn = (enabled: boolean) => change.mutate(() => workbenchClient.remote.setEnabled(enabled));
  const close = () => {
    pairing.reset();
    void workbenchClient.remote.cancelPairing().catch(() => {});
  };
  const used = remote.devices.length > before;

  return <>
    {paired && <p className="text-xs text-muted">Turn remote access on or off, and add devices, on your Mac.</p>}
    {!paired && <Machines />}
    {!paired && <PageGroup label="Remote access" id="settings-remote">
      <SettingRows rows={[{
        id: 'remote', label: toggleLabel,
        description: remote.enabled ? 'Closing the window keeps Yokai running. Quitting stops remote access.'
          : 'Devices on the same network as this Mac can connect.',
        control: <Toggle label={toggleLabel} checked={remote.enabled} onChange={turn} />,
      }]} />
      {change.error && <Notice>{change.error.message}</Notice>}
      {remote.error && <Notice tone="caution" title="Yokai couldn’t open remote access"
        // Off and on again opens it anew, without asking a second time.
        actions={<Button variant="secondary" onClick={() => change.mutate(() => workbenchClient.remote.setEnabled(true))}>Try again</Button>}>
        {remote.error}</Notice>}
      {!remote.enabled && <p className="text-xs text-subtle">A laptop also accepts connections on other private networks it joins.</p>}
    </PageGroup>}
    {remote.address && <PageGroup label="Address" id="settings-address">
      <ul className="ui-list"><li className="ui-row justify-between gap-2">
        <span className="min-w-0 font-mono text-xs wrap-anywhere">{remote.address}</span>
        <CopyButton label="Copy address" onCopy={() => workbenchClient.agents.copyReplyCode(remote.address!)} />
      </li></ul>
    </PageGroup>}
    {(remote.address || remote.devices.length > 0) && <PageGroup label="Paired devices" id="settings-paired"
      action={!paired && remote.address && <Button variant="secondary" disabled={pairing.isPending}
        onClick={() => { setBefore(remote.devices.length); pairing.mutate(); }}>Add device</Button>}>
      {pairing.error && <Notice>{pairing.error.message}</Notice>}
      {!remote.devices.length ? <p className="text-xs text-muted">No devices yet. Add one to show a code for its camera.</p>
        : <ul className="ui-list">{remote.devices.map((device) => <li key={device.id} className="ui-row min-h-11 gap-3 py-2">
          <GlobeIcon className="shrink-0 self-start text-subtle" />
          <div className="min-w-0 flex-1"><p className="text-ui font-medium wrap-anywhere">{device.name}</p>
            <p className="text-xs text-muted">{pairedText(device)}</p></div>
          <IconButton label={`Remove ${device.name}`} onClick={() => setRemoving(device)}><TrashIcon /></IconButton>
        </li>)}</ul>}
    </PageGroup>}
    <Modal title="Add device" open={Boolean(pairing.data) && !used} onOpenChange={(next) => { if (!next) close(); }}>
      {pairing.data && <Code code={pairing.data} onExpired={close} onCancel={close} />}
    </Modal>
    <Modal title="Remove this device?" open={Boolean(removing)} initialFocus="#remove-cancel" onOpenChange={(next) => { if (!next) setRemoving(undefined); }}>
      <p className="mt-3 text-ui text-muted wrap-anywhere">{removing?.name} can no longer connect to this Mac until it is paired again.</p>
      <div className="mt-4 flex justify-end gap-2">
        <Button id="remove-cancel" variant="secondary" onClick={() => setRemoving(undefined)}>Cancel</Button>
        <Button variant="danger" onClick={() => {
          if (removing) change.mutate(() => workbenchClient.remote.removeDevice(removing.id));
          setRemoving(undefined);
        }}>Remove</Button>
      </div>
    </Modal>
  </>;
}

function Code({ code: { url, expiresAt, rows }, onExpired, onCancel }: { code: PairingCode; onExpired(): void; onCancel(): void }) {
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 1_000);
    return () => clearInterval(timer);
  }, []);
  useEffect(() => { if (now >= expiresAt) onExpired(); }, [now, expiresAt, onExpired]);

  return <>
    <div className="mt-3 grid justify-items-center gap-3 text-center">
      {/* Dark on light in both themes, so that a camera can read it. */}
      <svg role="img" aria-label="Pairing code" viewBox={`-4 -4 ${rows.length + 8} ${rows.length + 8}`} shapeRendering="crispEdges"
        className="ui-squircle size-56 max-w-full rounded-field bg-white fill-black">
        {rows.map((row, y) => [...row].map((dark, x) => dark === '1' && <rect key={`${x}-${y}`} x={x} y={y} width="1" height="1" />))}
      </svg>
      <p className="text-ui text-muted">Scan with your phone’s camera. The code works once.</p>
      <p className="text-xs text-muted">The first time, your phone warns about the connection. Continue to the site.</p>
      <p className="text-xs tabular-nums text-subtle">{timeLeft(expiresAt - now)}</p>
    </div>
    <div className="mt-4 flex justify-end gap-2">
      <CopyButton label="Copy link" onCopy={() => workbenchClient.agents.copyReplyCode(url)} />
      <Button variant="secondary" onClick={onCancel}>Cancel</Button>
    </div>
  </>;
}
