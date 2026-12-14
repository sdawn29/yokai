import { useState } from 'react';
import { questionLimits } from '@yokai/workbench-contract';
import type { AgentAnswer, AgentQuestion, AgentQuestionRequest } from '@yokai/workbench-contract';
import {
  Button, Checkbox, CheckboxGroup, CheckboxIndicator, CommandIcon, CornerDownLeftIcon, ListChecksIcon, QuestionIcon, Radio,
  RadioGroup, RadioIndicator, TextField,
} from '@yokai/ui';
import { nativeTrafficLights } from '../../../platform/client';

const row = 'flex cursor-pointer items-start gap-2.5 border-b border-line px-3 py-2 last:border-b-0 has-data-checked:bg-selected hover:bg-raised';

function Choices({ question, answer, onChange }: { question: AgentQuestion; answer: AgentAnswer; onChange(answer: AgentAnswer): void }) {
  const items = question.options!.map(({ value, label, description }) => <label key={value} className={row}>
    {question.multiple
      ? <Checkbox value={value} className="mt-0.5 shrink-0">
        <CheckboxIndicator><svg aria-hidden="true" viewBox="0 0 16 16"><rect x="4" y="4" width="8" height="8" rx="1.5" fill="currentColor" /></svg></CheckboxIndicator>
      </Checkbox>
      // The theme's squircles would make a radio look like a checkbox.
      : <Radio value={value} className="mt-0.5 shrink-0 [corner-shape:round]!"><RadioIndicator className="[corner-shape:round]!" /></Radio>}
    <span className="grid min-w-0">
      <span className="text-ui font-medium wrap-anywhere">{label}</span>
      {description && <span className="text-caption text-muted wrap-anywhere">{description}</span>}
    </span>
  </label>);
  return question.multiple
    ? <CheckboxGroup aria-label={question.prompt} value={answer.picks} className="grid gap-0"
      onValueChange={(picks: string[]) => onChange({ ...answer, picks })}>{items}</CheckboxGroup>
    // A single pick and a typed answer replace each other.
    : <RadioGroup aria-label={question.prompt} value={answer.picks[0] ?? ''} className="grid gap-0"
      onValueChange={(pick) => onChange({ picks: [String(pick)] })}>{items}</RadioGroup>;
}

export function PendingQuestion({ request, provider, disabled, onAnswer }: {
  request: AgentQuestionRequest;
  provider: string;
  disabled: boolean;
  /** `null` skips every question. */
  onAnswer(answers: AgentAnswer[] | null): void;
}) {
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

  return <section aria-label="Question" className="group flex min-h-0 min-w-0 flex-col overflow-hidden rounded-field bg-caution-soft"
    onKeyDown={(event) => {
      const send = event.key === 'Enter' && (event.metaKey || event.ctrlKey);
      if (!send && event.key !== 'Escape') return;
      // Also stops a focused button from clicking itself on the same key.
      event.preventDefault();
      if (disabled || event.repeat) return;
      if (!send) onAnswer(null);
      else if (ready) forward();
    }}>
    <div className="flex items-start gap-2 px-3 pt-3 pb-2">
      <QuestionIcon aria-hidden="true" size={13} className="mt-0.5 shrink-0 text-caution" />
      <div className="max-h-24 min-w-0 flex-1 overflow-auto">
        <h3 className="text-ui font-semibold text-caution">{provider} has a question</h3>
        {intro && <p className="text-xs leading-5 text-muted wrap-anywhere">{intro}</p>}
        <p className="text-ui leading-5 wrap-anywhere">{question.prompt}</p>
      </div>
      {questions.length > 1 && <p className="shrink-0 text-caption text-muted">{question.title ? `${question.title} · ` : ''}{step + 1} of {questions.length}</p>}
    </div>
    {/* Gives up height in a short window, so the buttons never leave the card. */}
    <div key={question.key} className="max-h-60 min-h-10 overflow-auto border-y border-line bg-sidebar">
      {question.options && <Choices question={question} answer={answer} onChange={change} />}
      {(question.otherKey || typed) && <div className="px-3 py-2">
        <TextField label={typed ? question.title ?? 'Answer' : 'Other'} value={answer.text ?? ''} maxLength={questionLimits.answer}
          placeholder={typed ? '' : 'Type your own answer'}
          onChange={(event) => change({ picks: question.multiple ? answer.picks : [], text: event.currentTarget.value })} />
      </div>}
    </div>
    <div className="flex flex-wrap items-center justify-end gap-2 p-3">
      <p aria-hidden="true" className="invisible me-auto flex items-center gap-1 text-caption text-muted group-focus-within:visible">
        {nativeTrafficLights ? <CommandIcon size={11} /> : 'Ctrl'}<CornerDownLeftIcon size={11} /> {last ? 'send' : 'next'} · Esc skip
      </p>
      <Button variant="secondary" aria-keyshortcuts="Escape" disabled={disabled} onClick={() => onAnswer(null)}>Skip</Button>
      {step > 0 && <Button variant="secondary" onClick={() => setStep(step - 1)}>Back</Button>}
      <Button variant="primary" aria-keyshortcuts="Meta+Enter Control+Enter" disabled={!ready} onClick={forward}>
        {last ? questions.length > 1 ? 'Send answers' : 'Send answer' : 'Next'}
      </Button>
    </div>
  </section>;
}

const unanswered = {
  skipped: 'You skipped. Claude carries on without an answer.',
  expired: 'Not answered in time.',
  cancelled: 'Not answered.',
};

/** What the reply keeps once a question is settled. */
export function QuestionRecord({ request }: { request: AgentQuestionRequest & { status: Exclude<AgentQuestionRequest['status'], 'pending'> } }) {
  const { status, questions, answers } = request;
  return <div className="grid gap-2 rounded-field bg-raised px-3 py-2">
    <p className="flex items-center gap-1.5 text-caption font-semibold text-subtle">
      <ListChecksIcon size={12} />{status === 'answered' ? 'You answered' : unanswered[status]}
    </p>
    {status === 'answered' && <dl className="grid gap-1.5">{questions.map((question, index) => {
      const answer = answers?.[index];
      const picked = answer?.picks.map((pick) => question.options?.find(({ value }) => value === pick)?.label ?? pick) ?? [];
      return <div key={question.key}>
        <dt className="text-xs text-muted wrap-anywhere">{question.prompt}</dt>
        <dd className="text-ui wrap-anywhere">{[...picked, answer?.text?.trim()].filter(Boolean).join(', ') || 'No answer'}</dd>
      </div>;
    })}</dl>}
  </div>;
}
