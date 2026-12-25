import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { Machine, MachineSetupStep, MachinesStatus } from '@yokai/workbench-contract';
import { Button, FlatTabs, IconButton, LaptopIcon, Loading, Modal, Notice, PageGroup, StatusLabel, TextField, TrashIcon } from '@yokai/ui';
import { workbenchClient } from '../../../platform/client';

const key = ['settings', 'machines'];
const states = {
  connected: { words: 'Connected', indicator: 'on' },
  offline: { words: 'Offline', indicator: 'failed' },
  changed: { words: 'Certificate changed', indicator: 'failed' },
  removed: { words: 'Not paired', indicator: 'failed' },
} as const satisfies Record<Machine['state'], unknown>;

const ways = [{ value: 'link', label: 'Pairing link' }, { value: 'ssh', label: 'Over SSH' }] as const;
const steps: Record<MachineSetupStep, (host: string) => string> = {
  connect: (host) => `Connecting to ${host}`,
  copy: (host) => `Copying Yokai to ${host}`,
  build: (host) => `Installing and building on ${host}. This takes a few minutes.`,
  start: (host) => `Starting Yokai on ${host}`,
  pair: (host) => `Pairing with ${host}`,
};

/** Other Macs running Yokai that this one is paired with. */
export function Machines() {
  const cache = useQueryClient();
  // Each look asks the other Macs, so it is often only while one is being paired.
  const status = useQuery({
    queryKey: key, queryFn: workbenchClient.remote.machines, staleTime: 0,
    refetchInterval: (query) => query.state.data?.pairing || query.state.data?.setup ? 1_000 : 10_000,
  });
  const change = useMutation({
    mutationFn: (action: () => Promise<MachinesStatus>) => action(),
    onSuccess: (next) => cache.setQueryData(key, next),
  });
  const pair = useMutation({
    mutationFn: workbenchClient.remote.pairMachine,
    onSuccess: (next) => { cache.setQueryData(key, next); setAdding(false); },
  });
  const setUp = useMutation({
    mutationFn: workbenchClient.remote.setUpMachine,
    onSuccess: (next) => { cache.setQueryData(key, next); setAdding(false); },
  });
  const [adding, setAdding] = useState(false);
  const [way, setWay] = useState<'ssh' | 'link'>('link');
  const [host, setHost] = useState('');
  const [link, setLink] = useState('');
  const [name, setName] = useState('');
  const [removing, setRemoving] = useState<Machine>();
  const { machines = [], pairing, setup } = status.data ?? {};
  const stopSetup = () => change.mutate(workbenchClient.remote.cancelMachineSetup);
  const busy = pair.isPending || setUp.isPending;
  const given = (way === 'ssh' ? host : link).trim();
  const stopPairing = () => change.mutate(workbenchClient.remote.cancelMachinePairing);

  return <PageGroup label="Machines" id="settings-machines"
    action={<Button variant="secondary" onClick={() => { pair.reset(); setUp.reset(); setLink(''); setHost(''); setName(''); setWay('link'); setAdding(true); }}>Add machine</Button>}>
    {status.error && <Notice>{status.error.message}</Notice>}
    {change.error && <Notice>{change.error.message}</Notice>}
    {machines.length === 0 ? <p className="text-xs text-muted">No other Macs yet. Pair one that runs Yokai.</p>
      : <ul className="ui-list">{machines.map((machine) => <li key={machine.id} className="ui-row min-h-11 gap-3 py-2">
        <LaptopIcon className="shrink-0 text-subtle" />
        <div className="min-w-0 flex-1"><p className="text-ui font-medium wrap-anywhere">{machine.name}</p>
          <p className="font-mono text-xs wrap-anywhere text-muted">{machine.address}</p></div>
        <StatusLabel indicator={states[machine.state].indicator} tint>{states[machine.state].words}</StatusLabel>
        <IconButton label={`Remove ${machine.name}`} danger onClick={() => setRemoving(machine)}><TrashIcon /></IconButton>
      </li>)}</ul>}

    <Modal title="Add machine" open={adding} onOpenChange={setAdding} dismissible={!busy}>
      <form className="mt-3 grid gap-3" onSubmit={(event) => {
        event.preventDefault();
        if (!given) return;
        const named = name.trim() ? { name: name.trim() } : {};
        if (way === 'ssh') setUp.mutate({ host: given, ...named });
        else pair.mutate({ link: given, ...named });
      }}>
        <FlatTabs label="How to add it" value={way} tabs={ways} onChange={(next) => { pair.reset(); setUp.reset(); setWay(next); }} />
        {way === 'ssh' ? <>
          <p className="text-ui text-muted">Yokai copies this checkout to the other Mac, builds it, starts it in the background and pairs. It needs Remote Login, SSH key sign-in, Node.js and pnpm there.</p>
          <TextField autoFocus label="SSH address" placeholder="name@mac-mini.local" value={host} maxLength={200} spellCheck={false} autoCapitalize="off"
            onChange={(event) => setHost(event.currentTarget.value)} error={setUp.error ? 'Enter an address such as name@mac-mini.local.' : undefined} />
        </> : <>
          <p className="text-ui text-muted">On the other Mac, run <code className="font-mono text-xs">pnpm yokai pair</code> and paste the link it prints for another Mac.</p>
          <TextField autoFocus label="Pairing link" value={link} maxLength={500} onChange={(event) => setLink(event.currentTarget.value)} error={pair.error?.message} />
        </>}
        <TextField label="Name" value={name} maxLength={40} onChange={(event) => setName(event.currentTarget.value)} />
        <p className="-mt-2 text-xs text-muted">Optional. Left empty, the Mac keeps its own name.</p>
        <p className="text-xs text-subtle">Once paired, this Mac can do there whatever you can do at that Mac.{way === 'ssh' && ' Remote access is turned on there.'}</p>
        <div className="flex justify-end gap-2">
          <Button type="button" variant="secondary" disabled={busy} onClick={() => setAdding(false)}>Cancel</Button>
          <Button type="submit" variant="primary" disabled={busy || !given}>{way === 'ssh' ? 'Set up' : 'Pair'}</Button>
        </div>
      </form>
    </Modal>

    <Modal title={setup?.error ? 'Not set up' : `Setting up ${setup?.host ?? ''}`} open={Boolean(setup)} onOpenChange={(next) => { if (!next) stopSetup(); }}>
      <div className="mt-3 grid gap-3">
        {setup?.error ? <Notice title={setup.error} detail={setup.detail}>Nothing was paired.</Notice>
          : setup && <Loading size="line">{steps[setup.step](setup.host)}</Loading>}
        <div className="flex justify-end gap-2">
          <Button variant="secondary" onClick={stopSetup}>{setup?.error ? 'Close' : 'Cancel'}</Button>
          {setup?.error && <Button variant="primary" onClick={() => setUp.mutate({ host: setup.host, ...(name.trim() && { name: name.trim() }) })}>Try again</Button>}
        </div>
      </div>
    </Modal>

    <Modal title={pairing?.error ? 'Not paired' : `Approve on ${pairing?.name ?? ''}`} open={Boolean(pairing)} onOpenChange={(next) => { if (!next) stopPairing(); }}>
      <div className="mt-3 grid gap-3">
        {pairing?.error ? <Notice>{pairing.error}</Notice> : <>
          <p className="text-ui text-muted wrap-anywhere">Choose Allow on {pairing?.name}, or answer in the terminal that printed the link.</p>
          <StatusLabel indicator="running">Waiting</StatusLabel>
        </>}
        <div className="flex justify-end gap-2"><Button variant="secondary" onClick={stopPairing}>{pairing?.error ? 'Close' : 'Cancel'}</Button></div>
      </div>
    </Modal>

    <Modal title="Remove this machine?" open={Boolean(removing)} initialFocus="#remove-machine-cancel" onOpenChange={(next) => { if (!next) setRemoving(undefined); }}>
      <p className="mt-3 text-ui text-muted wrap-anywhere">This Mac forgets how to reach {removing?.name}. {removing?.name} lists this Mac until it is removed there.</p>
      <div className="mt-4 flex justify-end gap-2">
        <Button id="remove-machine-cancel" variant="secondary" onClick={() => setRemoving(undefined)}>Cancel</Button>
        <Button variant="danger" onClick={() => {
          if (removing) change.mutate(() => workbenchClient.remote.removeMachine(removing.id));
          setRemoving(undefined);
        }}>Remove</Button>
      </div>
    </Modal>
  </PageGroup>;
}
