import { useState } from 'react';
import { createRoot } from 'react-dom/client';
import { Checkbox, CheckboxGroup, CheckboxIndicator } from '@ui-sdk/react/checkbox';
import { Radio, RadioGroup, RadioIndicator } from '@ui-sdk/react/radio';
import { QuestionIcon } from '@phosphor-icons/react';
import {
  ArrowUpIcon, Button, CommandIcon, CornerDownLeftIcon, FolderIcon, ListChecksIcon, SegmentedControl,
  SegmentedControlItem, TextField,
} from '../../src';
import './style.css';

interface Question {
  title: string;
  prompt: string;
  multiple?: boolean;
  /** Without options the question is a plain text field. */
  options?: { label: string; description?: string }[];
  other?: boolean;
}

const claude: Question[] = [
  { title: 'Storage', prompt: 'Which storage should the cache use?', other: true, options: [
    { label: 'In memory', description: 'Fastest, and empty again after a restart' },
    { label: 'SQLite', description: 'One file beside the settings; survives restarts' },
    { label: 'Redis', description: 'Shared between processes, needs a server' },
  ] },
  { title: 'Scope', prompt: 'What should be cached? Pick any.', multiple: true, other: true, options: [
    { label: 'Model lists' }, { label: 'Slash commands' }, { label: 'File search results' },
  ] },
  { title: 'Expiry', prompt: 'How long should an entry live?', other: true, options: [
    { label: '5 minutes' }, { label: 'Until the app closes' },
  ] },
];

const scenes = {
  three: { name: 'Three questions', who: 'Claude Code has a question', questions: claude },
  one: { name: 'One question', who: 'Claude Code has a question', questions: claude.slice(0, 1) },
  server: { name: 'MCP server form', who: 'The tickets server has a question', questions: [
    { title: 'Project', prompt: 'Which project should the ticket go in?', options: [{ label: 'Workbench' }, { label: 'Extensions' }] },
    { title: 'Summary', prompt: 'A one-line summary for the ticket' },
  ] as Question[] },
  unsupported: { name: 'Unsupported form', who: '', questions: [] as Question[] },
};
type Scene = keyof typeof scenes;
interface Answer { picks: string[]; text: string }
const empty: Answer = { picks: [], text: '' };

const row = 'flex cursor-pointer items-start gap-2.5 border-b border-line px-3 py-2 last:border-b-0 has-data-checked:bg-selected hover:bg-raised';

function Options({ question, answer, onChange }: { question: Question; answer: Answer; onChange(answer: Answer): void }) {
  const items = question.options!.map((option) => <label key={option.label} className={row}>
    {question.multiple
      ? <Checkbox value={option.label} className="mt-0.5 shrink-0"><CheckboxIndicator><svg aria-hidden="true" viewBox="0 0 16 16"><rect x="4" y="4" width="8" height="8" rx="1.5" fill="currentColor" /></svg></CheckboxIndicator></Checkbox>
      : <Radio value={option.label} className="mt-0.5 shrink-0 [corner-shape:round]!"><RadioIndicator className="[corner-shape:round]!" /></Radio>}
    <span className="grid min-w-0">
      <span className="text-ui font-medium wrap-anywhere">{option.label}</span>
      {option.description && <span className="text-caption text-muted wrap-anywhere">{option.description}</span>}
    </span>
  </label>);
  return question.multiple
    ? <CheckboxGroup aria-label={question.prompt} value={answer.picks} className="grid gap-0"
      onValueChange={(picks: string[]) => onChange({ ...answer, picks })}>{items}</CheckboxGroup>
    // Typing an answer replaces a single pick.
    : <RadioGroup aria-label={question.prompt} value={answer.picks[0] ?? ''} className="grid gap-0"
      onValueChange={(pick) => onChange({ picks: [String(pick)], text: '' })}>{items}</RadioGroup>;
}

function Card({ who, questions, onDone }: { who: string; questions: Question[]; onDone(answers?: Answer[]): void }) {
  const [step, setStep] = useState(0);
  const [answers, setAnswers] = useState<Answer[]>(() => questions.map(() => empty));
  const question = questions[step]!;
  const answer = answers[step]!;
  const last = step === questions.length - 1;
  const answered = Boolean(answer.picks.length || answer.text.trim());
  const change = (next: Answer) => setAnswers(answers.map((item, index) => index === step ? next : item));
  const forward = () => last ? onDone(answers) : setStep(step + 1);
  return <section aria-label="Question" className="flex min-w-0 flex-col overflow-hidden rounded-field bg-caution-soft"
    onKeyDown={(event) => {
      if (event.key === 'Enter' && (event.metaKey || event.ctrlKey) && answered) forward();
      if (event.key === 'Escape') onDone();
    }}>
    <div className="flex items-start gap-2 px-3 pt-3 pb-2">
      <QuestionIcon aria-hidden="true" size={13} className="mt-0.5 shrink-0 text-caution" />
      <div className="min-w-0 flex-1">
        <h3 className="m-0 text-ui font-semibold text-caution">{who}</h3>
        <p className="m-0 text-ui leading-5 wrap-anywhere">{question.prompt}</p>
      </div>
      {questions.length > 1 && <p className="m-0 shrink-0 text-caption text-muted">{question.title} · {step + 1} of {questions.length}</p>}
    </div>
    <div key={step} className="max-h-60 overflow-auto border-y border-line bg-sidebar">
      {question.options && <Options question={question} answer={answer} onChange={change} />}
      {(question.other || !question.options) && <div className="px-3 py-2">
        <TextField label={question.options ? 'Other' : question.title} value={answer.text}
          placeholder={question.options ? 'Type your own answer' : ''}
          onChange={(event) => change({ picks: question.multiple ? answer.picks : [], text: event.currentTarget.value })} />
      </div>}
    </div>
    <div className="flex flex-wrap items-center justify-end gap-2 p-3">
      <p className="m-0 me-auto flex items-center gap-1 text-caption text-muted">
        <CommandIcon size={11} /><CornerDownLeftIcon size={11} /> {last ? 'send' : 'next'} · Esc skip
      </p>
      <Button variant="secondary" onClick={() => onDone()}>Skip</Button>
      {step > 0 && <Button variant="secondary" onClick={() => setStep(step - 1)}>Back</Button>}
      <Button variant="primary" disabled={!answered} onClick={forward}>{last ? (questions.length > 1 ? 'Send answers' : 'Send answer') : 'Next'}</Button>
    </div>
  </section>;
}

/** What the reply keeps once the questions are answered. */
function Record({ questions, answers }: { questions: Question[]; answers?: Answer[] }) {
  return <div role="status" className="grid gap-2 rounded-field bg-raised px-3 py-2">
    <p className="m-0 flex items-center gap-1.5 text-caption font-semibold text-subtle">
      <ListChecksIcon size={12} />{answers ? 'You answered' : 'You skipped. Claude carries on without an answer.'}
    </p>
    {answers && <dl className="m-0 grid gap-1.5">{questions.map((question, index) => <div key={question.title}>
      <dt className="text-xs text-muted">{question.prompt}</dt>
      <dd className="m-0 text-ui wrap-anywhere">{[...answers[index]!.picks, answers[index]!.text.trim()].filter(Boolean).join(', ')}</dd>
    </div>)}</dl>}
  </div>;
}

function Mock() {
  const [scene, setScene] = useState<Scene>('three');
  const [done, setDone] = useState<{ answers?: Answer[] }>();
  const [run, setRun] = useState(0);
  const current = scenes[scene];
  const asking = scene !== 'unsupported' && !done;
  const pick = (next: Scene) => { setScene(next); setDone(undefined); setRun(run + 1); };
  return <main className="mx-auto grid max-w-2xl gap-6 px-4 py-6">
    <header className="grid gap-2">
      <h1 className="m-0 text-xl font-semibold">Claude's questions</h1>
      <p className="m-0 text-ui text-muted">Pick a situation. The card works; nothing is sent. Choosing a situation again restarts it.</p>
      <SegmentedControl aria-label="Situation" value={scene} onValueChange={(next) => pick(next as Scene)}>
        {Object.entries(scenes).map(([value, item]) => <SegmentedControlItem key={value} value={value} onClick={() => pick(value as Scene)}>{item.name}</SegmentedControlItem>)}
      </SegmentedControl>
    </header>
    <div className="grid gap-2 border border-solid border-line bg-canvas p-4">
      <div className="ms-auto max-w-[80%] rounded-surface bg-raised px-3 py-2 text-sm">
        {scene === 'server' ? 'File a ticket for the approval bug.' : 'Add a cache for the slow lookups.'}
      </div>
      {scene === 'unsupported' && <div role="status" className="rounded-field bg-danger-soft p-3">
        <h3 className="m-0 text-ui font-semibold text-danger">✕ Form declined: Yokai can’t show it</h3>
        <p className="m-0 text-xs leading-5">The tickets server asked for a number field. Yokai shows choices and text fields only, so it declined the form.</p>
      </div>}
      {done && <Record questions={current.questions} answers={done.answers} />}
      {asking && <Card key={run} who={current.who} questions={current.questions} onDone={(answers) => setDone({ answers })} />}
      <div className="ui-input-shell flex items-end gap-2 border border-solid border-line bg-sidebar p-2">
        <p className="m-0 min-w-0 flex-1 px-2 py-1.5 text-ui leading-5 text-subtle">{asking ? 'Waiting for your answer above…' : 'Message Claude Code…'}</p>
        <Button variant="action" aria-label="Send message" disabled><ArrowUpIcon size={16} /></Button>
      </div>
      <div className="flex flex-wrap items-center gap-1.5 px-1">
        <button type="button" className="ui-chip"><FolderIcon size={14} />yokai</button>
        <span className="flex-1" />
        <button type="button" className="ui-chip text-ink">Opus 5.5 · High</button>
      </div>
    </div>
  </main>;
}

createRoot(document.getElementById('root')!).render(<Mock />);
