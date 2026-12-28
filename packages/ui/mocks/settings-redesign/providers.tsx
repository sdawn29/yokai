import { useState } from 'react';
import type { ReactNode } from 'react';
import claude from '../../../../apps/web/src/features/sessions/assets/claude.svg';
import codex from '../../../../apps/web/src/features/sessions/assets/codex.svg';
import cursor from '../../../../apps/web/src/features/sessions/assets/cursor-cube.svg';
import grok from '../../../../apps/web/src/features/sessions/assets/grok.svg';
import { Button, CopyButton, Notice, PlainButton, StatusLabel, Switch } from '../../src';
import { Rows } from './parts';
import type { Row } from './parts';

export type State = 'normal' | 'first' | 'failed';
export type AgentId = 'claude' | 'codex' | 'cursor' | 'grok';
type Setup = 'ready' | 'update' | 'signIn' | 'missing' | 'failed' | 'off';

const logos = { claude, codex, cursor, grok };
const tones = { claude: '', codex: 'logo-dark', cursor: 'logo-light', grok: 'logo-light' };
export function Logo({ id, size = 16 }: { id: AgentId; size?: number }) {
  return <img src={logos[id]} alt="" width={size} height={size} className={`object-contain ${tones[id]}`} />;
}

export const agents: { id: AgentId; name: string; about: string; vendor: string; version: string; path: string; command: string }[] = [
  { id: 'claude', name: 'Claude Code', about: 'Anthropic’s coding agent', vendor: 'Anthropic', version: '2.1.14', path: '~/.local/bin/claude', command: 'curl -fsSL https://claude.ai/install.sh | bash' },
  { id: 'codex', name: 'Codex', about: 'OpenAI’s coding agent', vendor: 'OpenAI', version: '0.92.0', path: '~/.local/bin/codex', command: 'curl -fsSL https://chatgpt.com/codex/install.sh | sh' },
  { id: 'cursor', name: 'Cursor', about: 'Cursor’s agent in the terminal', vendor: 'Cursor', version: '2026.12.10', path: '~/.local/bin/cursor-agent', command: 'curl https://cursor.com/install -fsS | bash' },
  { id: 'grok', name: 'Grok Build', about: 'xAI’s coding agent', vendor: 'xAI', version: '1.4.2', path: '~/.grok/bin/grok', command: 'curl -fsSL https://x.ai/cli/install.sh | bash' },
];
const start: Record<State, Record<AgentId, Setup>> = {
  normal: { claude: 'ready', codex: 'update', cursor: 'signIn', grok: 'missing' },
  first: { claude: 'missing', codex: 'missing', cursor: 'missing', grok: 'missing' },
  failed: { claude: 'ready', codex: 'failed', cursor: 'signIn', grok: 'missing' },
};
const status = {
  ready: ['on', 'Ready'], update: ['running', 'Update available'], signIn: ['attention', 'Sign in needed'],
  missing: ['off', 'Not installed'], failed: ['failed', 'Update failed'], off: ['off', 'Off'],
} as const;

export function Providers({ state, say }: { state: State; say(text: string): void }) {
  const [chosen, setChosen] = useState<AgentId>('claude');
  const [setups, setSetups] = useState(start[state]);
  const agent = agents.find(({ id }) => id === chosen)!;
  const setup = setups[chosen];
  const move = (next: Setup) => setSetups({ ...setups, [chosen]: next });
  const installed = setup !== 'missing' && setup !== 'off';
  const behind = setup === 'update' || setup === 'failed';

  const rows: Row[] = [
    ...(installed ? [{
      id: 'version', label: 'Version', text: behind ? `${agent.version} is installed. 0.94.1 is available.` : `${agent.version}. Up to date.`,
      below: setup === 'failed' && <Notice form="line">The installer could not reach the network. Codex still runs the version it had.</Notice>,
      control: behind && <Button variant="secondary" onClick={() => move('ready')}>{setup === 'failed' ? 'Try again' : 'Update'}</Button>,
    }] : []),
    ...(setup === 'missing' ? [{ id: 'command', label: 'Install command', text: <code className="font-mono text-xs">{agent.command}</code>,
      control: <CopyButton label="Copy install command" onCopy={() => navigator.clipboard.writeText(agent.command)} /> }] : []),
    { id: 'path', label: 'Executable', text: setup === 'missing' ? 'No executable found' : <span className="font-mono">{agent.path}</span>,
      control: <Button variant="secondary" onClick={() => say('Opens the file picker')}>Choose file</Button> },
  ];
  const next: ReactNode = setup === 'missing' ? <NextStep text={`Installs ${agent.name} with ${agent.vendor}’s installer. You sign in afterwards.`} action="Install" onClick={() => move('signIn')} />
    : setup === 'signIn' ? <NextStep text="Sign in happens in your browser. Yokai does not keep your account details." action="Sign in" onClick={() => move('ready')} /> : null;

  return <div className="grid min-w-0 @2xl:grid-cols-[12rem_minmax(0,1fr)]">
    <div role="group" aria-label="Agents" className="grid content-start gap-0.5 py-3 @2xl:pe-3" >
      {agents.map(({ id, name }) => <PlainButton key={id} aria-pressed={id === chosen} onClick={() => setChosen(id)}
        className="ui-press flex min-h-12 w-full min-w-0 items-center justify-start gap-3 rounded-control border-0 bg-transparent px-2 py-1 text-start text-ink hover:bg-raised aria-pressed:bg-selected">
        <Logo id={id} />
        <span className="grid min-w-0"><span className="text-ui font-medium">{name}</span>
          <span className="text-xs"><StatusLabel indicator={status[setups[id]][0]}>{status[setups[id]][1]}</StatusLabel></span></span>
      </PlainButton>)}
    </div>
    <section aria-label={agent.name} className="provider-detail min-w-0 pt-3 @2xl:ps-6">
      <div className="flex min-h-12 items-center gap-3">
        <span className="ui-emblem"><Logo id={chosen} /></span>
        <div className="min-w-0 flex-1"><h4 className="m-0 text-heading font-semibold">{agent.name}</h4><p className="m-0 text-xs text-muted">{agent.about}</p></div>
        {setup !== 'missing' && <Switch aria-label={`Enable ${agent.name}`} checked={setup !== 'off'} onCheckedChange={(on) => move(on ? 'ready' : 'off')} />}
      </div>
      {next}
      <div className="mt-3 rule-t"><Rows rows={rows} /></div>
    </section>
  </div>;
}

function NextStep({ text, action, onClick }: { text: string; action: string; onClick(): void }) {
  return <div className="ui-surface mt-3 flex flex-wrap items-center gap-3 p-3">
    <p className="m-0 min-w-0 flex-1 basis-48 text-ui">{text}</p><Button variant="primary" onClick={onClick}>{action}</Button>
  </div>;
}
