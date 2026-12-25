/** What a paired device is given. It reaches this Mac, and never a Mac this one is paired with. */
import { YokaiError } from '@yokai/workbench-contract';
import type { Actions, AgentUpdate, AgentView } from '@yokai/workbench-contract';
import { agentChanged } from '@yokai/workbench-contract/channels';
import type { IpcHandlers } from '../receive';

export function deviceEvent(channel: string, payload: unknown) {
  if (channel !== agentChanged) return payload;
  const { changed, ...update } = payload as AgentUpdate;
  return { ...update, machines: undefined, changed: changed?.filter(({ session }) => !session.machine) };
}

const deviceSnapshot = (view: AgentView): AgentView =>
  ({ ...view, machines: undefined, sessions: view.sessions.filter(({ machine }) => !machine) });

/** Every operation, sent to the paired Mac it belongs to when that is not this one. */
export function relayed(own: IpcHandlers, relay: {
  route(action: keyof Actions, args: never): (() => Promise<unknown>) | undefined;
}, fromDevice: () => boolean) {
  return Object.fromEntries(Object.entries(own).map(([name, run]) => [name, (args: never) => {
    const action = name as keyof Actions;
    const route = relay.route(action, args);
    const value = run as (given: never) => Promise<unknown>;
    if (!fromDevice()) return route ? route() : value(args);
    if (route) throw new YokaiError('FORBIDDEN', 'Do this on your Mac.');
    return action === 'agentSnapshot' ? (value(args) as Promise<AgentView>).then(deviceSnapshot) : value(args);
  }])) as IpcHandlers;
}
