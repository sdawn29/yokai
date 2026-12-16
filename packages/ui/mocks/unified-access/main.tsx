import { useState } from 'react';
import { createRoot } from 'react-dom/client';
import claudeLogo from '../../../../apps/web/src/features/sessions/assets/claude.svg';
import codexLogo from '../../../../apps/web/src/features/sessions/assets/codex.svg';
import grokLogo from '../../../../apps/web/src/features/sessions/assets/grok.svg';
import ollamaLogo from '../../../../apps/web/src/features/sessions/assets/ollama.svg';
import {
  ActionMenu, ArrowUpIcon, Button, FolderIcon, HandIcon, LightningIcon, ListChecksIcon, PaperclipIcon, PencilIcon, PlusIcon, SegmentedControl,
  SegmentedControlItem, Select, ShieldWarningIcon, TriangleAlertIcon, XIcon,
} from '../../src';
import './style.css';

const order = ['ask', 'edit', 'auto', 'full'] as const;
type Level = typeof order[number];

/** One list for every agent: the same names, descriptions and rule. */
const levels = {
  ask: { label: 'Ask', detail: 'Asks before edits and commands', tone: 'neutral' as const, Icon: HandIcon, edit: 'asks you', command: 'asks you' },
  edit: { label: 'Accept edits', detail: 'Edits project files, asks before commands', tone: 'violet' as const, Icon: PencilIcon, edit: 'approved by Yokai', command: 'asks you' },
  auto: { label: 'Auto', detail: 'The agent decides what to ask', tone: 'caution' as const, Icon: LightningIcon, edit: 'the agent decides', command: 'the agent decides' },
  full: { label: 'Full access', detail: 'Edits and runs without asking', tone: 'danger' as const, Icon: ShieldWarningIcon, edit: 'approved by Yokai', command: 'approved by Yokai' },
};

type Agent = {
  name: string;
  logo: string;
  invert?: boolean;
  model: string;
  /** What the agent is told. Absent for a local model, which has no access or plan controls. */
  sent?: { asking: string; auto: string; full: string; plan: string };
  today?: { value: string; label: string; detail: string }[];
};

const agents: Record<'claude' | 'codex' | 'grok' | 'ollama', Agent> = {
  claude: {
    name: 'Claude Code', logo: claudeLogo, model: 'Opus 5.5 · High',
    sent: { asking: 'permissionMode: default', auto: 'permissionMode: auto', full: 'permissionMode: default', plan: 'permissionMode: plan' },
    today: [
      { value: 'default', label: 'Manual', detail: 'Asks before acting' },
      { value: 'acceptEdits', label: 'Accept edits', detail: 'Edits files without asking' },
      { value: 'plan', label: 'Plan', detail: 'Plans first, changes nothing' },
      { value: 'auto', label: 'Auto', detail: 'The agent decides what to ask' },
    ],
  },
  codex: {
    name: 'Codex', logo: codexLogo, invert: true, model: 'GPT-6 · High',
    sent: { asking: 'approvalPolicy: untrusted', auto: 'approvalPolicy: on-request · sandbox: workspaceWrite · approvalsReviewer: auto_review', full: 'approvalPolicy: never · sandbox: dangerFullAccess', plan: 'collaborationMode: plan · sandbox: readOnly' },
    today: [
      { value: 'workspace', label: 'Default permissions', detail: 'Edit workspace files' },
      { value: 'full', label: 'Full access', detail: 'Unrestricted, no prompts' },
      { value: 'profile', label: 'CI profile', detail: 'Custom Codex permission profile' },
    ],
  },
  grok: {
    name: 'Grok Build', logo: grokLogo, model: 'Grok 5',
    sent: { asking: 'mode: default · yoloMode: false · autoMode: false', auto: 'mode: default · yoloMode: false · autoMode: true', full: 'mode: default · yoloMode: false · autoMode: false', plan: 'mode: plan · yoloMode: false · autoMode: false' },
    today: [
      { value: 'default', label: 'Manual', detail: 'Asks before acting' },
      { value: 'plan', label: 'Plan', detail: 'Plans first, changes nothing' },
      { value: 'auto', label: 'Auto', detail: 'The agent decides what to ask' },
    ],
  },
  ollama: { name: 'Ollama', logo: ollamaLogo, invert: true, model: 'qwen3:4b' },
};
type AgentId = keyof typeof agents;

const todayLooks = {
  default: levels.ask, workspace: levels.edit, acceptEdits: levels.edit, full: levels.full,
  auto: levels.auto, plan: { tone: 'info' as const, Icon: ListChecksIcon },
  profile: { tone: 'caution' as const, Icon: ShieldWarningIcon },
};

function Mock() {
  const [view, setView] = useState('proposed');
  const [agentId, setAgentId] = useState<AgentId>('claude');
  const [access, setAccess] = useState<Level>('ask');
  const [plan, setPlan] = useState(false);
  const [ready, setReady] = useState(false);
  const [note, setNote] = useState('');
  const [today, setToday] = useState<Partial<Record<AgentId, string>>>({});
  const [claudeModel, setClaudeModel] = useState('auto');

  const agent = agents[agentId];
  const proposed = view === 'proposed';
  // Where Auto is missing the thread keeps the choice and behaves as Ask.
  const noAuto = agentId === 'claude' && claudeModel === 'no-auto';
  const effective: Level = access === 'auto' && noAuto ? 'ask' : access;
  const accessName = levels[effective].label;
  const todayValue = today[agentId] ?? agent.today?.[0]?.value ?? '';

  // The level belongs to the thread and every agent has all of them, so it stays put.
  function chooseAgent(next: AgentId) {
    setAgentId(next);
    setReady(false);
    setPlan((on) => on && Boolean(agents[next].sent));
    setNote('');
  }

  function chooseScene(next: string) {
    const planned = next === 'plan' && Boolean(agent.sent);
    setReady(planned);
    setPlan(planned);
    setNote('');
  }

  return <main className="mx-auto grid max-w-2xl gap-4 px-4 py-6">
    <header className="grid gap-2">
      <h1 className="m-0 text-xl font-semibold">The same access levels for every agent</h1>
      <p className="m-0 text-ui text-muted">Switch agents and levels. The controls work; nothing is sent.</p>
      <div className="flex flex-wrap gap-2">
        <SegmentedControl aria-label="Design" value={view} onValueChange={(next) => { setView(next as string); setReady(false); setNote(''); }}>
          <SegmentedControlItem value="today">Today</SegmentedControlItem>
          <SegmentedControlItem value="proposed">Proposed</SegmentedControlItem>
        </SegmentedControl>
        <SegmentedControl aria-label="Agent" value={agentId} onValueChange={(next) => chooseAgent(next as AgentId)}>
          {Object.entries(agents).map(([id, { name }]) => <SegmentedControlItem key={id} value={id}>{name}</SegmentedControlItem>)}
        </SegmentedControl>
        {proposed && agent.sent && <SegmentedControl aria-label="Situation" value={ready ? 'plan' : 'chat'} onValueChange={(next) => chooseScene(next as string)}>
          <SegmentedControlItem value="chat">Composing</SegmentedControlItem>
          <SegmentedControlItem value="plan">Plan ready</SegmentedControlItem>
        </SegmentedControl>}
      </div>
    </header>

    <div className="grid gap-2 border border-solid border-line bg-canvas p-3">
      <div className="ms-auto max-w-[80%] rounded-surface bg-raised px-3 py-2 text-sm">Fix the approval limit and add a test.</div>
      {ready && <section aria-label="Plan" className="flex min-w-0 flex-col gap-2.5 rounded-field bg-caution-soft p-3">
        <div className="flex items-center gap-2">
          <TriangleAlertIcon aria-hidden="true" size={12} className="shrink-0 text-caution" />
          <h2 className="m-0 text-ui font-semibold text-caution">{agent.name} has a plan</h2>
        </div>
        <ol className="m-0 list-decimal rounded-field bg-inset py-2 pe-3 ps-8 text-ui leading-6">
          <li>Stop repeating file text in approval details.</li>
          <li>Show a notice when a request is too large to display.</li>
          <li>Cover both with tests.</li>
        </ol>
        <div className="flex flex-wrap items-center justify-end gap-2">
          <p className="m-0 me-auto text-caption text-muted">Runs at {accessName}</p>
          <Button variant="secondary" onClick={() => { setReady(false); setNote(`${agent.name} keeps planning.`); }}>Keep planning</Button>
          <Button variant="primary" onClick={() => { setReady(false); setPlan(false); setNote(`Plan approved. Running at ${accessName}.`); }}>Implement plan</Button>
        </div>
      </section>}

      <div className="ui-input-shell flex items-end gap-2 border border-solid border-line bg-sidebar p-2">
        <ActionMenu label="Add" trigger={<PlusIcon size={16} />} size="main" side="top" align="start"
          items={[
            { value: 'attach', label: 'Attach files', icon: <PaperclipIcon size={16} /> },
            ...(proposed && agent.sent ? [{ value: 'plan', label: 'Plan mode', detail: 'Plan first, change nothing', icon: <ListChecksIcon size={16} />, checked: plan, separated: true }] : []),
          ]}
          onAction={(value) => { if (value === 'plan') { setPlan(!plan); setReady(false); setNote(''); } }} />
        <p className="m-0 min-w-0 flex-1 px-2 py-1.5 text-ui leading-5 text-subtle">
          {proposed && plan ? 'Describe what to plan…' : `Message ${agent.name}…`}
        </p>
        <Button variant="action" aria-label="Send message" disabled><ArrowUpIcon size={16} /></Button>
      </div>

      <div className="flex min-w-0 flex-wrap items-center gap-1.5 px-1">
        <button type="button" className="ui-chip"><FolderIcon size={14} />yokai</button>
        {proposed && plan && agent.sent && <button type="button" aria-label="Turn off Plan mode" className="ui-chip text-info" onClick={() => { setPlan(false); setReady(false); }}>
          <ListChecksIcon size={14} />Plan<XIcon size={12} />
        </button>}
        <span className="flex-1" />
        {proposed && agent.sent && <>
          <Select label="Access" variant="outline" side="top" align="end" value={access}
            items={order.map((id) => {
              const { label, detail, tone, Icon } = levels[id];
              return { value: id, label, detail: id === 'auto' && noAuto ? 'Not on this model. Asks instead' : detail, tone, icon: <Icon size={14} /> };
            })}
            onValueChange={(next) => { setAccess(next as Level); setNote(''); }} />
        </>}
        {!proposed && agent.today && <Select label="Mode" variant="outline" side="top" align="end" value={todayValue}
          items={agent.today.map((item) => {
            const { tone, Icon } = todayLooks[item.value as keyof typeof todayLooks];
            return { ...item, tone, icon: <Icon size={14} /> };
          })}
          onValueChange={(next) => setToday((all) => ({ ...all, [agentId]: next }))} />}
        {agentId === 'claude'
          ? <Select label="Model" variant="outline" side="top" align="end" value={claudeModel} onValueChange={(next) => { setClaudeModel(next); setNote(''); }}
            icon={<img src={agent.logo} alt="" width={14} height={14} className="size-3.5 object-contain" />}
            items={[{ value: 'auto', label: agent.model }, { value: 'no-auto', label: 'A model without Auto' }]} />
          : <button type="button" className="ui-chip text-ink">
            <img src={agent.logo} alt="" width={14} height={14} className={agent.invert ? 'size-3.5 object-contain invert' : 'size-3.5 object-contain'} />
            {agent.model}
          </button>}
      </div>

      <p role="status" className="m-0 min-h-4 px-1 text-caption text-muted">{note}</p>
      {proposed && access === 'auto' && noAuto && <p className="m-0 rounded-field bg-info-soft p-3 text-xs leading-5">
        This model has no Auto, so it asks before edits and commands.
      </p>}
      {proposed && access === 'full' && agent.sent && <p className="m-0 flex items-start gap-2 rounded-field bg-danger-soft p-3 text-xs leading-5">
        <ShieldWarningIcon aria-hidden="true" size={14} className="mt-0.5 shrink-0 text-danger" />
        <span>{plan ? 'Full access resumes after the plan. Planning changes nothing.'
          : `${agent.name} edits files and runs commands without asking. Yokai’s own tools still ask.`}</span>
      </p>}
    </div>

    <section aria-label="What happens" className="grid gap-1">
      <h2 className="ui-group-label m-0">{proposed ? `What happens with ${agent.name}` : 'Today'}</h2>
      <div className="rounded-field bg-inset px-3 py-2 text-xs leading-5 text-muted">
        {!agent.sent ? <p className="m-0">No access or plan controls. Its only tools are Yokai’s, which ask on every call.</p>
          : !proposed ? <p className="m-0">{agent.name}’s own list of modes, under its own names.</p>
            : <>
              <dl className="m-0 grid grid-cols-[auto_1fr] gap-x-4">
                <dt>Edit a project file</dt><dd className="m-0 text-ink">{plan ? 'not while planning' : levels[effective].edit}</dd>
                <dt>Run a command</dt><dd className="m-0 text-ink">{plan ? 'not while planning' : levels[effective].command}</dd>
              </dl>
              <p className="m-0 mt-1 font-mono wrap-anywhere">{plan ? agent.sent.plan : effective === 'full' ? agent.sent.full : effective === 'auto' ? agent.sent.auto : agent.sent.asking}</p>
            </>}
      </div>
    </section>
  </main>;
}

createRoot(document.getElementById('root')!).render(<Mock />);
