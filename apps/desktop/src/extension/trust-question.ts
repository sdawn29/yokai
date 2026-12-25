import type { ExtensionManifest } from '@yokai/sdk';
import type { Confirmation, ConfirmationRow } from '@yokai/workbench-contract';
import { visible } from '../agents/approval-view';
import type { Candidate } from './discovery';
import { confines } from './sandbox';
import type { Declared, Trusted } from './trust-store';

export const declaredBy = ({ version, programs = [], reviews = false, writes = false, credential }: ExtensionManifest): Declared =>
  ({ version, programs: [...programs], reviews, writes, ...(credential && { endpoint: credential.endpoint }) });

const all = (names: readonly string[]) => new Intl.ListFormat('en-GB').format(names);

function abilities({ programs, reviews, writes, endpoint }: Omit<Declared, 'version'>): ConfirmationRow[] {
  return [
    ...(programs.length ? [{ icon: 'program' as const, title: `Runs ${all(programs)}`, note: 'With the accounts they are signed in to' }] : []),
    ...(reviews ? [{ icon: 'agents' as const, title: 'Asks your agents to review code', note: 'Yokai asks you each time' }] : []),
    ...(writes ? [{ icon: 'write' as const, title: 'Asks your agents to write text', note: 'Yokai does not ask each time' }] : []),
    ...(endpoint ? [{ icon: 'token' as const, title: 'Uses a token you save', note: `Yokai sends it to ${visible(endpoint)}` }] : []),
  ];
}

/** Asks to trust an extension, or to trust it again, with what is new since `saved` first. */
export function extensionQuestion({ manifest, root }: Candidate, saved?: Trusted, platform = process.platform): Confirmation {
  const now = declaredBy(manifest);
  const before = saved?.id === manifest.id ? saved.declared : undefined;
  const account: ConfirmationRow = confines(manifest, platform)
    ? { icon: 'sandbox', title: 'Runs in a sandbox', note: 'Its code cannot read your files, use the network or run programs' }
    : { icon: 'account', title: 'Runs as you', note: 'Its code can use your files, network and programs' };
  const added = before ? abilities({
    programs: now.programs.filter((name) => !before.programs.includes(name)),
    reviews: now.reviews && !before.reviews,
    writes: now.writes && !before.writes,
    ...(now.endpoint !== before.endpoint && now.endpoint && { endpoint: now.endpoint }),
  }) : [];
  const same = before ? abilities({
    programs: now.programs.filter((name) => before.programs.includes(name)),
    reviews: now.reviews && before.reviews,
    writes: now.writes && before.writes,
    ...(now.endpoint === before.endpoint && now.endpoint && { endpoint: now.endpoint }),
  }) : abilities(now);
  const version = before && before.version !== now.version ? `${before.version} to ${now.version}` : now.version;
  return {
    title: `Trust ${visible(manifest.name)}${saved ? ' again' : ''}?`,
    details: [visible(root), `${manifest.id} ${version}`],
    reason: saved
      ? 'Its manifest or main file changed since you trusted it. Cancel removes it from Yokai and keeps its folder.'
      : 'You are adding this extension. Trusting it lets its code run.',
    groups: added.length
      ? [{ label: 'New since you trusted it', rows: added.map((row) => ({ ...row, isNew: true })) }, { label: 'Same as before', rows: [account, ...same] }]
      : [{ label: 'What it can do', rows: [account, ...same] }],
    body: 'Yokai asks again if its manifest or main file changes, not when its other files do. You can remove it on its page.',
    confirm: 'Trust this extension',
  };
}
