import { useState } from 'react';
import type { KeyboardEvent, ReactNode } from 'react';
import { agentProviderNames, questionLimits } from '@yokai/workbench-contract';
import type { AgentAnswer, AgentProvider, AgentQuestion, AgentQuestionRequest } from '@yokai/workbench-contract';
import { Button, Card, Checkbox, CheckboxGroup, CheckboxIndicator, ChevronLeftIcon, Input, PencilIcon, QuestionIcon, Radio,
  RadioGroup, RadioIndicator, Textarea } from '@yokai/ui';
import { usePhone } from '../../../platform/client';
import { AllowKeys, DraftKept, KeyHint } from './approval-card';
import { Spirit } from './live-status';
import { useAnswerCard } from './use-answer-card';

const row = 'flex min-h-7.5 cursor-pointer items-start gap-1 rounded-control py-1 pe-2 hover:bg-selected has-data-checked:bg-selected';

/** The one leading column, so every glyph, control and label lines up. */
function Lead({ children }: { children: ReactNode }) {
  return <span className="flex h-5 w-control shrink-0 items-center justify-center">{children}</span>;
}

function Choices({ question, answer, ready, onChange }: { question: AgentQuestion; answer: AgentAnswer; ready: boolean; onChange(answer: AgentAnswer): void }) {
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
    {index < 9 && <KeyHint ready={ready}>{index + 1}</KeyHint>}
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
  const { card, ready: settled, early } = useAnswerCard();
  const waiting = disabled || !settled;
  const ready = !disabled && (answer.picks.length > 0 || Boolean(answer.text?.trim()) || (typed && !question.required));
  const change = (next: AgentAnswer) => setAnswers(answers.map((item, index) => index === step ? next : item));
  function finish(result: AgentAnswer[] | null) {
    if (waiting) return;
    // Kept here while the answer is on its way, since the button it was on turns off.
    card.current?.focus({ preventScroll: true });
    onAnswer(result);
  }
  const forward = () => last ? finish(answers) : !waiting && setStep(step + 1);
  const keys = (event: KeyboardEvent<HTMLElement>) => {
    if (early(event)) return;
    const send = event.key === 'Enter' && (event.metaKey || event.ctrlKey);
    if (send || event.key === 'Escape') {
      // Also stops a focused button from clicking itself on the same key.
      event.preventDefault();
      if (disabled || event.repeat) return;
      if (!send) finish(null);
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
  return <Card ref={card} dock label="Question" tabIndex={-1} onKeyDown={keys} className="reveal-detail ui-focus-delegate min-h-0"
    icon={phone ? <Spirit mood="needs" size={40} /> : <QuestionIcon size={16} className="text-caution" />} title={<span className="block max-h-24 overflow-auto">{question.prompt}</span>} actions={stop}
    meta={<>
      {questions.length > 1 && <span className="tabular-nums">{step + 1} of {questions.length}</span>}
      <span className="sr-only">{agentProviderNames[provider]} has a question</span>
    </>}
    footer={<>
      {(kept || step > 0) && <span className="card-notes me-auto flex min-w-0 items-center gap-2 @max-md:basis-full">
        {kept && <DraftKept />}
        {step > 0 && <Button variant="ghost" className="enabled:hover:bg-selected!" onClick={() => setStep(step - 1)}><ChevronLeftIcon size={12} aria-hidden="true" />Back</Button>}
      </span>}
      <Button variant="ghost" aria-keyshortcuts="Escape" className="enabled:hover:bg-selected!" disabled={disabled} aria-disabled={waiting} onClick={() => finish(null)}>Skip<KeyHint ready={settled}>Esc</KeyHint></Button>
      <Button variant="primary" aria-keyshortcuts="Meta+Enter Control+Enter" disabled={!ready} onClick={forward}>
        {last ? questions.length > 1 ? 'Send answers' : 'Send answer' : 'Next'}
        <KeyHint ready={settled}><AllowKeys /></KeyHint>
      </Button>
    </>}>
    {intro && <p className="max-h-20 shrink-0 overflow-auto py-1 ps-8 text-muted wrap-anywhere">{intro}</p>}
    {/* Gives up height in a short window, so the buttons never leave the card. */}
    <div key={question.key} className="max-h-60 min-h-10 overflow-auto">
      {question.options && <Choices question={question} answer={answer} ready={settled} onChange={change} />}
      {question.options && question.otherKey && <div className="ui-focus-proxy flex min-h-7.5 items-center gap-1 rounded-control pe-2 has-[input:focus]:bg-selected">
        <Lead><PencilIcon size={16} aria-hidden="true" className="text-subtle" /></Lead>
        <Input aria-label="Other" placeholder="Something else" value={answer.text ?? ''} maxLength={questionLimits.answer}
          className="ui-focus-delegate min-w-0 flex-1 border-0 bg-transparent px-0! py-1 text-ui placeholder:text-subtle"
          onChange={(event) => change({ picks: question.multiple ? answer.picks : [], text: event.currentTarget.value })} />
      </div>}
      {typed && <div className="py-1 ps-8">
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
