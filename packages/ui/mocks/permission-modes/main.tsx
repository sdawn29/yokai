import { useState } from 'react';
import { createRoot } from 'react-dom/client';
import {
  ArrowUpIcon, Button, CommandIcon, CornerDownLeftIcon, FolderIcon, SegmentedControl, SegmentedControlItem,
  Select, TriangleAlertIcon,
} from '../../src';
import './style.css';

const modes = [
  { value: 'default', label: 'Manual', detail: 'asks first' },
  { value: 'acceptEdits', label: 'Accept edits', detail: 'edits freely' },
  { value: 'plan', label: 'Plan', detail: 'no changes' },
  { value: 'auto', label: 'Auto', detail: 'Claude decides' },
];

const scenes = { edit: 'Large file write', plan: 'Plan approval', large: 'Too large to show' } as const;
type Scene = keyof typeof scenes;

const fileText = `{
  "file_path": "apps/desktop/src/agents/permission-details.ts",
  "content": "import type { RequestPermissionRequest } from '@agentclientprotocol/sdk';

/** Everything the card shows, without repeating what the input already holds. */
export function permissionDetails({ toolCall }: RequestPermissionRequest) {
  const { title, rawInput, content, locations } = toolCall;
  const shown = new Set(strings(rawInput));
  const extra = content?.filter((item) => item.type !== 'diff' || !shown.has(item.newText));
  return format({ title, input: rawInput, locations, content: extra });
}
…"
}`;

const planSteps = [
  'Stop repeating file text in approval details, and raise the limit to 64 KB.',
  'Show a notice in the thread when a request is too large to display.',
  'Add the mode option to the agent contract and keep it per thread.',
  'Add the mode control to the composer, for Claude threads.',
  'Cover both with tests against the mock ACP agent.',
];

function Card({ scene, onAnswer }: { scene: Exclude<Scene, 'large'>; onAnswer(text: string): void }) {
  const plan = scene === 'plan';
  return <section aria-label="Approval required" className="flex min-w-0 flex-col gap-2.5 rounded-field bg-caution-soft p-3">
    <div className="flex items-start gap-2">
      <TriangleAlertIcon aria-hidden="true" size={12} className="mt-0.75 shrink-0 text-caution" />
      <div className="min-w-0">
        <h3 className="m-0 text-ui font-semibold text-caution">{plan ? 'Claude Code has a plan' : 'Claude Code needs your approval'}</h3>
        <p className="m-0 text-xs leading-5 text-muted wrap-anywhere">{plan ? 'Ready to code?' : 'Write apps/desktop/src/agents/permission-details.ts'}</p>
      </div>
    </div>
    {plan
      ? <div tabIndex={0} aria-label="Plan" className="max-h-48 overflow-auto rounded-field bg-inset px-3 py-2 text-ui leading-6">
        <ol className="m-0 list-decimal ps-5">{planSteps.map((step) => <li key={step}>{step}</li>)}</ol>
      </div>
      : <pre tabIndex={0} aria-label="Operation details" className="m-0 max-h-48 overflow-auto rounded-field bg-inset px-3 py-2 font-mono text-xs leading-5 whitespace-pre-wrap text-muted wrap-anywhere">{fileText}</pre>}
    <div className="flex flex-wrap items-center justify-end gap-2">
      <p className="m-0 me-auto flex items-center gap-1 text-caption text-muted">
        <CommandIcon size={11} /><CornerDownLeftIcon size={11} /> {plan ? 'approve' : 'allow'} · Esc {plan ? 'keep planning' : 'deny'}
      </p>
      <Button variant="secondary" onClick={() => onAnswer(plan ? 'Claude keeps planning.' : 'Denied.')}>{plan ? 'Keep planning' : 'Deny'}</Button>
      <Button variant="primary" onClick={() => onAnswer(plan ? 'Plan approved. Mode is now Manual.' : 'Allowed once.')}>{plan ? 'Approve plan' : 'Allow once'}</Button>
    </div>
  </section>;
}

function Mock() {
  const [scene, setScene] = useState<Scene>('edit');
  const [mode, setMode] = useState('default');
  const [answer, setAnswer] = useState('');
  const pick = (next: Scene) => { setScene(next); setAnswer(''); if (next === 'plan') setMode('plan'); else setMode('default'); };
  return <main className="mx-auto grid max-w-2xl gap-6 px-4 py-6">
    <header className="grid gap-2">
      <h1 className="m-0 text-xl font-semibold">Approvals and permission modes</h1>
      <p className="m-0 text-ui text-muted">Pick a situation. The mode chip and the buttons work; nothing is sent.</p>
      <SegmentedControl aria-label="Situation" value={scene} onValueChange={(next) => pick(next as Scene)}>
        {Object.entries(scenes).map(([value, label]) => <SegmentedControlItem key={value} value={value}>{label}</SegmentedControlItem>)}
      </SegmentedControl>
    </header>
    <div className="grid gap-2 border border-solid border-line bg-canvas p-4">
      <div className="ms-auto max-w-[80%] rounded-surface bg-raised px-3 py-2 text-sm">
        {scene === 'plan' ? 'Plan how to fix the approval limit.' : 'Add a helper that builds the approval details.'}
      </div>
      {scene === 'large' && <div role="status" className="rounded-field bg-danger-soft p-3">
        <h3 className="m-0 text-ui font-semibold text-danger">✕ Request denied: too large to show</h3>
        <p className="m-0 text-xs leading-5">Claude Code asked to write data/fixtures.json (212 KB). Yokai can show up to 64 KB, so it denied the request. Nothing was written.</p>
      </div>}
      <p role="status" className="m-0 min-h-5 text-ui text-muted">{answer}</p>
      {scene !== 'large' && !answer && <Card scene={scene} onAnswer={(text) => { setAnswer(text); if (text.startsWith('Plan approved')) setMode('default'); }} />}
      <div className="ui-input-shell flex items-end gap-2 border border-solid border-line bg-sidebar p-2">
        <p className="m-0 min-w-0 flex-1 px-2 py-1.5 text-ui leading-5 text-subtle">{scene !== 'large' && !answer ? 'Waiting for your approval above…' : 'Message Claude Code…'}</p>
        <Button variant="action" aria-label="Send message" disabled><ArrowUpIcon size={16} /></Button>
      </div>
      <div className="flex flex-wrap items-center gap-1.5 px-1">
        <button type="button" className="ui-chip"><FolderIcon size={14} />yokai</button>
        <span className="flex-1" />
        <Select label="Mode" variant="outline" side="top" align="end" value={mode} items={modes} onValueChange={setMode} />
        <button type="button" className="ui-chip text-ink">Opus 5.5 · High</button>
      </div>
    </div>
  </main>;
}

createRoot(document.getElementById('root')!).render(<Mock />);
