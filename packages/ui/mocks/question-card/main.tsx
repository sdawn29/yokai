import { useState } from 'react';
import type { KeyboardEvent, ReactNode } from 'react';
import { createRoot } from 'react-dom/client';
import { Input } from '@ui-sdk/react/input';
import claudeLogo from '../../../../apps/web/src/features/sessions/assets/claude.svg';
import {
  ArrowUpIcon, Button, Checkbox, CheckboxGroup, CheckboxIndicator, ChevronLeftIcon, CommandIcon, CornerDownLeftIcon, FolderIcon, PlusIcon,
  QuestionIcon, Radio, RadioGroup, RadioIndicator, SegmentedControl, SegmentedControlItem, Textarea,
} from '../../src';
import './style.css';

interface Question {
  key: string;
  title: string;
  prompt: string;
  multiple?: boolean;
  options?: { value: string; label: string; description?: string }[];
  otherKey?: string;
}
interface Answer { picks: string[]; text?: string }

const options = (...list: [string, string?][]) => list.map(([label, description]) => ({ value: label, label, description }));
const claude: Question[] = [
  { key: 'storage', title: 'Storage', prompt: 'Which storage should the cache use?', otherKey: 'o', options: options(
    ['In memory', 'Fastest, and empty again after a restart'],
    ['SQLite', 'One file beside the settings; survives restarts'],
    ['Redis', 'Shared between processes, needs a server'],
  ) },
  { key: 'scope', title: 'Scope', prompt: 'What should be cached? Pick any.', multiple: true, otherKey: 'o',
    options: options(['Model lists'], ['Slash commands'], ['File search results']) },
  { key: 'expiry', title: 'Expiry', prompt: 'How long should an entry live?', otherKey: 'o',
    options: options(['5 minutes'], ['Until the app closes']) },
];

const scenes = {
  three: { name: 'Three questions', questions: claude },
  one: { name: 'One question', questions: claude.slice(0, 1) },
  text: { name: 'Text answer', questions: [{ key: 's', title: 'Summary', prompt: 'A one-line summary for the ticket' }] as Question[] },
};
type Scene = keyof typeof scenes;

/* One option per row, edge to edge, split by rules. The number at its end picks it from the keyboard. */
const row = 'flex min-h-8 cursor-pointer items-start gap-2.5 px-3 py-1.5 hover:bg-raised has-data-checked:bg-selected';
const Lead = ({ children }: { children: ReactNode }) => <span className="flex h-5 w-4 shrink-0 items-center justify-center">{children}</span>;
const Key = ({ children }: { children: ReactNode }) => <kbd aria-hidden="true" className="ui-keycap opacity-50 group-focus-within:opacity-100">{children}</kbd>;

function Choices({ question, answer, onChange }: { question: Question; answer: Answer; onChange(answer: Answer): void }) {
  const items = question.options!.map(({ value, label, description }, index) => <label key={value} className={row}>
    <Lead>{question.multiple
      ? <Checkbox value={value} className="shrink-0">
        <CheckboxIndicator><svg aria-hidden="true" viewBox="0 0 16 16"><rect x="4" y="4" width="8" height="8" rx="1.5" fill="currentColor" /></svg></CheckboxIndicator>
      </Checkbox>
      : <Radio value={value} className="shrink-0 [corner-shape:round]!"><RadioIndicator className="[corner-shape:round]!" /></Radio>}</Lead>
    <span className="flex min-w-0 flex-1 flex-wrap items-baseline gap-x-2">
      <span className="text-ui wrap-anywhere">{label}</span>
      {description && <span className="text-caption text-subtle wrap-anywhere">{description}</span>}
    </span>
    <Key>{index + 1}</Key>
  </label>);
  return question.multiple
    ? <CheckboxGroup aria-label={question.prompt} value={answer.picks} className="ui-dividers grid gap-0"
      onValueChange={(picks: string[]) => onChange({ ...answer, picks })}>{items}</CheckboxGroup>
    : <RadioGroup aria-label={question.prompt} value={answer.picks[0] ?? ''} className="ui-dividers grid gap-0"
      onValueChange={(pick) => onChange({ picks: [String(pick)] })}>{items}</RadioGroup>;
}

const answered = (answer: Answer) => answer.picks.length > 0 || Boolean(answer.text?.trim());

function Card({ questions, onDone }: { questions: Question[]; onDone(answers: Answer[] | null): void }) {
  const [step, setStep] = useState(0);
  const [answers, setAnswers] = useState<Answer[]>(() => questions.map(() => ({ picks: [] })));
  const question = questions[step]!;
  const answer = answers[step]!;
  const last = step === questions.length - 1;
  const ready = answered(answer);
  const change = (next: Answer) => setAnswers(answers.map((item, index) => index === step ? next : item));
  const forward = () => last ? onDone(answers) : setStep(step + 1);
  const keys = (event: KeyboardEvent) => {
    const send = event.key === 'Enter' && (event.metaKey || event.ctrlKey);
    if (send || event.key === 'Escape') {
      event.preventDefault();
      if (event.repeat) return;
      if (!send) onDone(null);
      else if (ready) forward();
      return;
    }
    const typing = (event.target as Element).matches('textarea, input:not([type=radio], [type=checkbox])');
    const option = !typing && !event.metaKey && !event.ctrlKey && question.options?.[Number(event.key) - 1];
    if (!option) return;
    event.preventDefault();
    const { value } = option;
    change(question.multiple
      ? { ...answer, picks: answer.picks.includes(value) ? answer.picks.filter((pick) => pick !== value) : [...answer.picks, value] }
      : { picks: [value] });
  };

  return <section aria-label="Question" tabIndex={-1} onKeyDown={keys}
    className="group ui-focus-delegate flex min-w-0 flex-col overflow-hidden rounded-surface bg-sidebar">
    <div className="flex items-start gap-2.5 px-3 py-2.5">
      <Lead><QuestionIcon aria-hidden="true" size={14} className="text-caution" /></Lead>
      <h3 className="min-w-0 flex-1 text-ui font-semibold wrap-anywhere">{question.prompt}</h3>
      <p className="flex shrink-0 items-center gap-2 text-xs leading-5 text-subtle">
        {questions.length > 1 && <span className="tabular-nums">{step + 1} of {questions.length}</span>}
        <img src={claudeLogo} alt="" width={13} height={13} /><span className="sr-only">Asked by Claude Code</span>
      </p>
    </div>
    <div key={question.key} className="rule-t max-h-60 overflow-auto">
      {question.options && <Choices question={question} answer={answer} onChange={change} />}
      {question.options && question.otherKey && <div className="rule-t flex min-h-8 items-center gap-2.5 px-3 has-[input:focus]:bg-raised">
        <Lead><PlusIcon size={14} aria-hidden="true" className="text-subtle" /></Lead>
        <Input aria-label="Other answer" placeholder="Something else…" value={answer.text ?? ''}
          className="ui-focus-delegate min-w-0 flex-1 border-0 bg-transparent px-0! py-1.5 text-ui placeholder:text-subtle"
          onChange={(event) => change({ picks: question.multiple ? answer.picks : [], text: event.currentTarget.value })} />
      </div>}
      {!question.options && <div className="p-3">
        <Textarea aria-label={question.prompt} rows={2} placeholder="Type your answer" value={answer.text ?? ''}
          onChange={(event) => change({ picks: [], text: event.currentTarget.value })} />
      </div>}
    </div>
    <div className="rule-t flex flex-wrap items-center justify-end gap-2 px-3 py-2">
      {step > 0 && <Button variant="ghost" className="-ms-2 me-auto gap-2.5! px-2!" onClick={() => setStep(step - 1)}><Lead><ChevronLeftIcon size={14} aria-hidden="true" /></Lead>Back</Button>}
      <Button variant="ghost" aria-keyshortcuts="Escape" onClick={() => onDone(null)}>Skip<Key>esc</Key></Button>
      <Button variant="primary" aria-keyshortcuts="Meta+Enter Control+Enter" disabled={!ready} onClick={forward}>
        {last ? questions.length > 1 ? 'Send answers' : 'Send answer' : 'Next'}
        <span aria-hidden="true" className="flex items-center opacity-40 group-focus-within:opacity-70"><CommandIcon size={11} /><CornerDownLeftIcon size={11} /></span>
      </Button>
    </div>
  </section>;
}

/** What the reply keeps: the topic beside each answer, under a single rule. */
function Settled({ questions, answers }: { questions: Question[]; answers: Answer[] | null }) {
  return <div role="status" className="grid gap-1 border-s-2 border-line ps-3">
    <p className="flex items-center gap-1.5 text-caption font-semibold text-subtle">
      <QuestionIcon size={12} aria-hidden="true" />{answers ? 'You answered' : 'You skipped. Claude carries on without an answer.'}
    </p>
    {answers && <dl className="grid grid-cols-[max-content_minmax(0,1fr)] gap-x-4 text-ui">
      {questions.map((question, index) => <div key={question.key} className="contents">
        <dt className="text-muted" title={question.prompt}>{question.title}<span className="sr-only">: {question.prompt}</span></dt>
        <dd className="wrap-anywhere">{[...answers[index]!.picks, answers[index]!.text?.trim()].filter(Boolean).join(', ') || 'No answer'}</dd>
      </div>)}
    </dl>}
  </div>;
}

function Mock() {
  const [scene, setScene] = useState<Scene>('three');
  const [done, setDone] = useState<{ answers: Answer[] | null }>();
  const [run, setRun] = useState(0);
  const { questions } = scenes[scene];
  const restart = () => { setDone(undefined); setRun((value) => value + 1); };
  return <main className="mx-auto grid max-w-3xl gap-4 px-4 py-6">
    <header className="grid justify-items-start gap-2">
      <h1 className="text-xl font-semibold">Question card</h1>
      <p className="text-ui text-muted">The card works; nothing is sent. Focus it and press 1–9 to pick, ⌘⏎ to continue, esc to skip.</p>
      <SegmentedControl aria-label="Situation" value={scene} onValueChange={(next) => { setScene(next as Scene); restart(); }}>
        {Object.entries(scenes).map(([value, item]) => <SegmentedControlItem key={value} value={value}>{item.name}</SegmentedControlItem>)}
      </SegmentedControl>
      <Button variant="secondary" onClick={restart}>Restart</Button>
    </header>
    <div className="grid gap-3 border border-solid border-line bg-canvas p-4">
      <div className="ms-auto max-w-[80%] rounded-surface bg-raised px-3 py-2 text-sm">
        {scene === 'text' ? 'File a ticket for the approval bug.' : 'Add a cache for the slow lookups.'}
      </div>
      {done && <Settled questions={questions} answers={done.answers} />}
      {!done && <Card key={run} questions={questions} onDone={(answers) => setDone({ answers })} />}
      <div className="ui-input-shell flex items-end gap-2 border border-solid border-line bg-sidebar p-2">
        <p className="min-w-0 flex-1 px-2 py-1.5 text-ui leading-5 text-subtle">{done ? 'Message Claude Code…' : 'Waiting for your answer above…'}</p>
        <Button variant="action" aria-label="Send message" disabled><ArrowUpIcon size={16} /></Button>
      </div>
      <div className="flex"><button type="button" className="ui-chip"><FolderIcon size={14} />yokai</button></div>
    </div>
  </main>;
}

createRoot(document.getElementById('root')!).render(<Mock />);
