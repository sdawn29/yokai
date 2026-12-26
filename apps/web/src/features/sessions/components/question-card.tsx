import { useState } from 'react';
import type { KeyboardEvent, ReactNode } from 'react';
import { agentProviderNames, questionLimits } from '@yokai/workbench-contract';
import type { AgentAnswer, AgentProvider, AgentQuestion, AgentQuestionRequest } from '@yokai/workbench-contract';
import { Button, Card, Checkbox, CheckboxGroup, CheckboxIndicator, ChevronLeftIcon, CommandIcon, CornerDownLeftIcon, Input, PencilIcon, QuestionIcon, Radio,
  RadioGroup, RadioIndicator, Textarea, Keycaps } from '@yokai/ui';
import { nativeTrafficLights, usePhone } from '../../../platform/client';
import { DraftKept } from './approval-card';
import { Spirit } from './live-status';

const row = 'flex min-h-7.5 cursor-pointer items-start gap-2 rounded-control px-2 py-1 hover:bg-raised has-data-checked:bg-selected';

/** The one leading column, so every glyph, control and label lines up. */
function Lead({ children }: { children: ReactNode }) {
  return <span className="flex h-5 w-4 shrink-0 items-center justify-center">{children}</span>;
}

/** A key that answers, faint until the card has focus and the key works. */
function Key({ children }: { children: string }) {
  return <span aria-hidden="true" className="opacity-50 group-focus-within/card:opacity-100"><Keycaps keys={children} /></span>;
}

function Choices({ question, answer, onChange }: { question: AgentQuestion; answer: AgentAnswer; onChange(answer: AgentAnswer): void }) {
  const items = question.options!.map(({ value, label, description }, index) => <label key={value} className={row}>
    <Lead>{question.multiple
      ? <Checkbox value={value} className="shrink-0">
        <CheckboxIndicator><svg aria-hidden="true" viewBox="0 0 16 16"><rect x="4" y="4" width="8" height="8" rx="1.5" fill="currentColor" /></svg></CheckboxIndicator>
      </Checkbox>
      // The theme's squircles would make a radio look like a checkbox.
      : <Radio value={value} className="shrink-0 [corner-shape:round]!"><RadioIndicator className="[corner-shape:round]!" /></Radio>}</Lead>
    <span className="flex min-w-0 flex-1 flex-wrap items-baseline gap-x-2">
      <span className="text-ui wrap-anywhere">{label}</span>
      {description && <span className="text-caption text-subtle wrap-anywhere">{description}</span>}
    </span>
    {index < 9 && <Key>{String(index + 1)}</Key>}
  </label>);
  return question.multiple
    ? <CheckboxGroup aria-label={question.prompt} value={answer.picks} className="grid gap-0"
      onValueChange={(picks: string[]) => onChange({ ...answer, picks })}>{items}</CheckboxGroup>
    // A single pick and a typed answer replace each other.
    : <RadioGroup aria-label={question.prompt} value={answer.picks[0] ?? ''} className="grid gap-0"
      onValueChange={(pick) => onChange({ picks: [String(pick)] })}>{items}</RadioGroup>;
}

export function PendingQuestion({ request, provider, disabled, stop, kept, onAnswer }: {
  request: AgentQuestionRequest;
  provider: AgentProvider;
  disabled: boolean;
  /** Stops the whole turn: the message box, which has that button, is out of the way. */
  stop?: ReactNode;
  /** A message was being written and comes back after the answer. */
  kept?: boolean;
  /** `null` skips every question. */
  onAnswer(answers: AgentAnswer[] | null): void;
}) {
  const phone = usePhone();
  const { questions, intro } = request;
  const [step, setStep] = useState(0);
  const [answers, setAnswers] = useState<AgentAnswer[]>(() => questions.map(() => ({ picks: [] })));
  const question = questions[step]!;
  const answer = answers[step]!;
  const last = step === questions.length - 1;
  const typed = !question.options;
  const ready = !disabled && (answer.picks.length > 0 || Boolean(answer.text?.trim()) || (typed && !question.required));
  const change = (next: AgentAnswer) => setAnswers(answers.map((item, index) => index === step ? next : item));
  const forward = () => last ? onAnswer(answers) : setStep(step + 1);
  const keys = (event: KeyboardEvent) => {
    const send = event.key === 'Enter' && (event.metaKey || event.ctrlKey);
    if (send || event.key === 'Escape') {
      // Also stops a focused button from clicking itself on the same key.
      event.preventDefault();
      if (disabled || event.repeat) return;
      if (!send) onAnswer(null);
      else if (ready) forward();
      return;
    }
    // A digit picks the option beside it, except where it is being typed.
    if (disabled || event.repeat || event.metaKey || event.ctrlKey || event.altKey) return;
    if ((event.target as Element).matches('textarea, input:not([type=radio], [type=checkbox])')) return;
    const value = question.options?.[Number(event.key) - 1]?.value;
    if (value === undefined) return;
    event.preventDefault();
    change(question.multiple
      ? { ...answer, picks: answer.picks.includes(value) ? answer.picks.filter((pick) => pick !== value) : [...answer.picks, value] }
      : { picks: [value] });
  };

  // Focusable so that a click anywhere in it makes its keys work.
  return <Card dock label="Question" tabIndex={-1} onKeyDown={keys} className="reveal-detail ui-focus-delegate min-h-0"
    icon={phone ? <Spirit mood="needs" size={40} /> : <QuestionIcon size={16} className="shrink-0 text-caution" />} title={<span className="block max-h-24 overflow-auto">{question.prompt}</span>} actions={stop}
    meta={<>
      {questions.length > 1 && <span className="tabular-nums">{step + 1} of {questions.length}</span>}
      <span className="sr-only">{agentProviderNames[provider]} has a question</span>
    </>}
    footer={<>
      {kept && <DraftKept />}
      {step > 0 && <Button variant="ghost" className="me-auto" onClick={() => setStep(step - 1)}><ChevronLeftIcon size={12} aria-hidden="true" />Back</Button>}
      <Button variant="ghost" aria-keyshortcuts="Escape" disabled={disabled} onClick={() => onAnswer(null)}>Skip<Key>Esc</Key></Button>
      <Button variant="primary" aria-keyshortcuts="Meta+Enter Control+Enter" disabled={!ready} onClick={forward}>
        {last ? questions.length > 1 ? 'Send answers' : 'Send answer' : 'Next'}
        <span aria-hidden="true" className="key-hint flex items-center opacity-40 group-focus-within/card:opacity-70">
          {nativeTrafficLights ? <CommandIcon size={12} /> : 'Ctrl'}<CornerDownLeftIcon size={12} />
        </span>
      </Button>
    </>}>
    {intro && <p className="max-h-20 shrink-0 overflow-auto px-3 pb-2 leading-5 text-muted wrap-anywhere">{intro}</p>}
    {/* Gives up height in a short window, so the buttons never leave the card. */}
    <div key={question.key} className="rule-t max-h-60 min-h-10 overflow-auto p-1">
      {question.options && <Choices question={question} answer={answer} onChange={change} />}
      {question.options && question.otherKey && <div className="ui-focus-proxy flex min-h-7.5 items-center gap-2 rounded-control px-2 has-[input:focus]:bg-raised">
        <Lead><PencilIcon size={16} aria-hidden="true" className="text-subtle" /></Lead>
        <Input aria-label="Other" placeholder="Something else" value={answer.text ?? ''} maxLength={questionLimits.answer}
          className="ui-focus-delegate min-w-0 flex-1 border-0 bg-transparent px-0! py-1 text-ui placeholder:text-subtle"
          onChange={(event) => change({ picks: question.multiple ? answer.picks : [], text: event.currentTarget.value })} />
      </div>}
      {typed && <div className="p-2">
        <Textarea aria-label={question.title ?? 'Answer'} rows={2} placeholder="Type your answer" value={answer.text ?? ''}
          maxLength={questionLimits.answer} onChange={(event) => change({ picks: [], text: event.currentTarget.value })} />
      </div>}
    </div>
  </Card>;
}

const unanswered = {
  skipped: 'You skipped. Claude carries on without an answer.',
  expired: 'Not answered in time.',
  cancelled: 'Not answered.',
};

/** What the reply keeps once a question is settled: one row, and one more for each question when there were several. */
export function QuestionRecord({ request }: { request: AgentQuestionRequest & { status: Exclude<AgentQuestionRequest['status'], 'pending'> } }) {
  const { status, questions, answers } = request;
  const replies = questions.map((question, index) => {
    const answer = answers?.[index];
    const picked = answer?.picks.map((pick) => question.options?.find(({ value }) => value === pick)?.label ?? pick) ?? [];
    return [...picked, answer?.text?.trim()].filter(Boolean).join(', ') || 'No answer';
  });
  const answered = status === 'answered';
  return <div className="grid min-w-0 gap-1 text-xs leading-5">
    <p className="flex min-h-7.5 min-w-0 items-start gap-2 py-1">
      <span className="flex h-5 shrink-0 items-center"><QuestionIcon size={16} className="text-subtle" /></span>
      <span className={`text-muted ${answered ? 'shrink-0' : ''}`}>{answered ? 'You answered' : unanswered[status]}</span>
      {answered && replies.length === 1 && <span className="min-w-0 wrap-anywhere" title={questions[0]!.prompt}>
        <span className="sr-only">{questions[0]!.prompt}: </span><span>{replies[0]}</span>
      </span>}
    </p>
    {answered && replies.length > 1 && <dl className="grid grid-cols-[fit-content(40%)_minmax(0,1fr)] gap-x-4 gap-y-1 ps-6">{questions.map((question, index) =>
      <div key={question.key} className="contents">
        <dt className="text-muted wrap-anywhere" title={question.title && question.prompt}>
          {question.title ?? question.prompt}{question.title && <span className="sr-only">: {question.prompt}</span>}
        </dt>
        <dd className="wrap-anywhere">{replies[index]}</dd>
      </div>)}</dl>}
  </div>;
}
