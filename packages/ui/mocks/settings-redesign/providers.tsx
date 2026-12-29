import { useState } from 'react';
import claude from '../../../../apps/web/src/features/sessions/assets/claude.svg';
import codex from '../../../../apps/web/src/features/sessions/assets/codex.svg';
import cursor from '../../../../apps/web/src/features/sessions/assets/cursor-cube.svg';
import grok from '../../../../apps/web/src/features/sessions/assets/grok.svg';
import { Accordion, AccordionHeader, AccordionItem, AccordionPanel, AccordionTrigger, Button, ChevronRightIcon, CopyButton, Notice, PlainButton, StatusLabel, Switch } from '../../src';
import { card, Rows } from './parts';
import type { Design, Row } from './parts';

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

interface DetailProps { agent: (typeof agents)[number]; setup: Setup; move(next: Setup): void; say(text: string): void }

function detailRows({ agent, setup, move, say }: DetailProps): Row[] {
  const behind = setup === 'update' || setup === 'failed';
  return [
    ...(setup !== 'missing' && setup !== 'off' ? [{
      id: 'version', label: 'Version', text: behind ? `${agent.version} is installed. 0.94.1 is available.` : `${agent.version}. Up to date.`,
      below: setup === 'failed' && <Notice form="line">The installer could not reach the network. Codex still runs the version it had.</Notice>,
      control: behind && <Button variant="secondary" onClick={() => move('ready')}>{setup === 'failed' ? 'Try again' : 'Update'}</Button>,
    }] : []),
    ...(setup === 'missing' ? [{ id: 'command', label: 'Install command', text: <code className="font-mono text-xs">{agent.command}</code>,
      control: <CopyButton label="Copy install command" onCopy={() => navigator.clipboard.writeText(agent.command)} /> }] : []),
    { id: 'path', label: 'Executable', text: setup === 'missing' ? 'No executable found' : <span className="font-mono">{agent.path}</span>,
      control: <Button variant="secondary" onClick={() => say('Opens the file picker')}>Choose file</Button> },
  ];
}
const nextStep = ({ agent, setup }: DetailProps) => setup === 'missing' ? { text: `Installs ${agent.name} with ${agent.vendor}’s installer. You sign in afterwards.`, action: 'Install', to: 'signIn' as const }
  : setup === 'signIn' ? { text: 'Sign in happens in your browser. Yokai does not keep your account details.', action: 'Sign in', to: 'ready' as const } : undefined;
const Status = ({ setup }: { setup: Setup }) => <StatusLabel indicator={status[setup][0]}>{status[setup][1]}</StatusLabel>;

export function Providers({ design, state, say }: { design: Design; state: State; say(text: string): void }) {
  const [chosen, setChosen] = useState<AgentId>('claude');
  const [setups, setSetups] = useState(start[state]);
  const detail = (agent: (typeof agents)[number]): DetailProps => ({ agent, setup: setups[agent.id], say, move: (next) => setSetups({ ...setups, [agent.id]: next }) });
  if (design === 'c') return <Accordion defaultValue={[state === 'first' ? 'claude' : 'codex']} className="w-full max-w-none border-0">
    {agents.map((agent) => <AccordionItem key={agent.id} value={agent.id} className="border-0 not-first:rule-t">
      <AccordionHeader className="m-0">
        <AccordionTrigger className="group flex min-h-12 w-full min-w-0 items-center gap-3 rounded-none px-4 py-2 text-start text-ink hover:bg-raised after:hidden">
          <Logo id={agent.id} />
          <span className="grid min-w-0 flex-1"><span className="text-ui font-medium">{agent.name}</span><span className="text-xs font-normal text-muted">{agent.about}</span></span>
          <span className="shrink-0 text-xs font-normal"><Status setup={setups[agent.id]} /></span>
          <ChevronRightIcon size={12} className="shrink-0 text-subtle transition-transform group-aria-expanded:rotate-90 motion-reduce:transition-none" />
        </AccordionTrigger>
      </AccordionHeader>
      <AccordionPanel className="p-0"><OpenDetail {...detail(agent)} /></AccordionPanel>
    </AccordionItem>)}
  </Accordion>;

  const agent = agents.find(({ id }) => id === chosen)!;
  const { setup, move } = detail(agent);
  const next = nextStep(detail(agent));
  const split = design === 'd';
  return <div className="grid min-w-0 @2xl:grid-cols-[12rem_minmax(0,1fr)]">
    <div role="group" aria-label="Agents" className={`grid content-start gap-0.5 ${split ? 'p-2' : 'py-3 @2xl:pe-3'}`}>
      {agents.map(({ id, name }) => <PlainButton key={id} aria-pressed={id === chosen} onClick={() => setChosen(id)}
        className="ui-press flex min-h-12 w-full min-w-0 items-center justify-start gap-3 rounded-control border-0 bg-transparent px-2 py-1 text-start text-ink hover:bg-raised aria-pressed:bg-selected">
        <Logo id={id} />
        <span className="grid min-w-0"><span className="text-ui font-medium">{name}</span><span className="text-xs"><Status setup={setups[id]} /></span></span>
      </PlainButton>)}
    </div>
    <section aria-label={agent.name} className={`provider-detail min-w-0 pt-3 ${split ? '' : '@2xl:ps-6'}`}>
      <div className={split ? 'px-4 pb-3' : ''}>
        <div className="flex min-h-12 items-center gap-3">
          <span className="ui-emblem"><Logo id={chosen} /></span>
          <div className="min-w-0 flex-1"><h4 className="m-0 text-heading font-semibold">{agent.name}</h4><p className="m-0 text-xs text-muted">{agent.about}</p></div>
          {setup !== 'missing' && <Switch aria-label={`Enable ${agent.name}`} checked={setup !== 'off'} onCheckedChange={(on) => move(on ? 'ready' : 'off')} />}
        </div>
        {next && <div className="ui-surface mt-3 flex flex-wrap items-center gap-3 p-3">
          <p className="m-0 min-w-0 flex-1 basis-48 text-ui">{next.text}</p><Button variant="primary" onClick={() => move(next.to)}>{next.action}</Button>
        </div>}
      </div>
      <div className={`rule-t ${split ? '' : 'mt-3'}`}><Rows inCard={split} rows={detailRows(detail(agent))} /></div>
    </section>
  </div>;
}

/** What an opened provider shows: what stands in the way first, then its switch and its rows, in a card of their own. */
function OpenDetail(props: DetailProps) {
  const { agent, setup, move } = props;
  const next = nextStep(props);
  return <div className={`mx-4 mt-1 mb-4 rounded-control! text-ink ${card}`}>
    <Rows inCard rows={[
      ...(next ? [{ id: 'next', label: next.action, text: next.text, control: <Button variant="primary" onClick={() => move(next.to)}>{next.action}</Button> }] : []),
      ...(setup === 'missing' ? [] : [{ id: 'on', label: 'Offer in new threads', control: <Switch aria-label={`Enable ${agent.name}`} checked={setup !== 'off'} onCheckedChange={(on) => move(on ? 'ready' : 'off')} /> }]),
      ...detailRows(props),
    ]} />
  </div>;
}
