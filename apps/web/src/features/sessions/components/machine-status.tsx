import { Loading, Notice } from '@yokai/ui';
import type { ViewMachine } from '@yokai/workbench-contract';

/** Why nothing can be asked of a paired Mac right now. Nothing while it is connected. */
export function MachineStatus({ machine, className = '' }: { machine: Pick<ViewMachine, 'name' | 'state'>; className?: string }) {
  const { name, state } = machine;
  if (state === 'connected') return null;
  if (state === 'connecting' || state === 'reconnecting') return <div className={`flex min-h-control items-center px-2 ${className}`}>
    <Loading size="line">{state === 'connecting' ? `Connecting to ${name}` : `Reconnecting to ${name}. The agent there keeps working.`}</Loading>
  </div>;
  return <Notice form="line" tone="caution" className={`px-2 ${className}`}>
    {state === 'offline' ? `${name} is offline. Wake it, or choose another machine.`
      : state === 'removed' ? `${name} no longer allows this Mac. Pair it again in Settings.`
        : `${name} shows a different certificate. Pair it again in Settings.`}
  </Notice>;
}
