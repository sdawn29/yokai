import { useEffect, useImperativeHandle, useLayoutEffect, useRef, useState } from 'react';
import type { ReactNode, RefObject } from 'react';
import { ActionMenu, ArrowUpIcon, BaseButton, Button, CollapseIcon, CornerDownLeftIcon, ExpandIcon, IconButton, ListChecksIcon, PaperclipIcon, PlusIcon, QuestionIcon,
  SlashMenu, SlashMenuInput, Spinner, Tooltip, XIcon } from '@yokai/ui';
import { attachmentBytes } from '@yokai/workbench-contract';
import type { AgentAttachment, WorkspaceScope } from '@yokai/workbench-contract';
import { mentionCodec } from '../data/mention-codec';
import { useFileMentions } from '../data/use-file-mentions';
import { stepHistory } from '../data/prompt-history';
import { copiedFromTerminal } from '../../terminal';
import { countLines, outputAttachment } from '../data/output-attachments';
import { addAttachments, placeOutput, readAttachments } from '../data/read-attachments';
import type { AttachmentProblem } from '../data/read-attachments';
import { AttachmentTextDialog } from './attachment-text-dialog';
import { AttachmentList } from './attachment-list';
import { isShortcut, useHint, useShortcut } from '../../shortcuts';
import { AccessSelect } from './access-select';
import type { AccessChoice } from './access-select';
import { AllowKeys } from './approval-card';
import { answerPause } from './use-answer-card';
import { fieldEnd, wraps } from './composer-lines';
import { useFades } from './use-fades';
import { ComposerStatus } from './composer-status';
import type { Fact } from './composer-status';
import { useSlashCommands } from './use-slash-commands';
import type { SlashContext } from './use-slash-commands';
import { usePhone } from '../../../platform/client';
import { useGrowth } from '../../../app/workbench-motion';
import { reducedMotion } from '../../../app/motion';
import { usePreferences } from '../../../app/preferences';

/**
 * The box holds only the message, with + and Send. Above it are what there is to say and where a new thread will run, and under it one row of what the thread is set to.
 * A request to answer takes the box over, and the draft waits behind it.
 */
export function SessionComposer({ draft, onDraft, onSend, disabled, limit, placeholder, setup, where, openProject, access, usage, options, modelOpener, plan, ask, facts: given, lead, request, review, stop, readOnly, followUp, sending, focusOnMount, inputRef, slash, attachments, files, onStartAnother, history }: {
  draft: string;
  onDraft(value: string): void;
  onSend(): void;
  disabled?: boolean;
  limit: number;
  placeholder: string;
  /** Where a new thread will run, above the box. */
  setup?: ReactNode;
  /** Where a started thread runs, in the row under the box. */
  where?: ReactNode;
  /** Opens the list of projects, for `/project` and its shortcut. */
  openProject?(): void;
  /** What the agent may do without asking. */
  access?: AccessChoice;
  /** What is left of the context, beside the model. */
  usage?: ReactNode;
  /** The model, whose button `/model` presses. */
  options?: ReactNode;
  /** Given what opens the model picker, for a fact whose way on is another agent. */
  modelOpener?: RefObject<(() => void) | null>;
  /** Plan mode, for an agent that can plan first. */
  plan?: { active: boolean; disabled?: boolean; onChange(active: boolean): void };
  /** A mode that answers without editing files or running commands. It and Plan are never on together. */
  ask?: { active: boolean; disabled?: boolean; onChange(active: boolean): void };
  /** Everything there is to say about the thread. The most pressing shows. */
  facts: readonly Fact[];
  /** A phone's live progress, over the status line. */
  lead?: ReactNode;
  /** A card to answer first. It takes the place of the message box, which keeps its draft and comes back after. */
  request?: ReactNode;
  /** A plan to start or change. It opens above the message, which keeps its place and its focus. */
  review?: { id: string; plan: ReactNode; description: string; disabled: boolean; onStart(): void };
  /** The Stop button, while a turn runs. */
  stop?: ReactNode;
  /** The thread carries on elsewhere: only what the status line says is left. */
  readOnly?: boolean;
  /** What pressing send does while a turn runs. */
  followUp?: 'steer' | 'queue' | 'revise';
  sending?: boolean;
  focusOnMount?: boolean;
  inputRef?: RefObject<HTMLDivElement | null>;
  /** The folders `@` searches. */
  files?: WorkspaceScope;
  /** Earlier prompts of this thread, newest first. Up in an empty field brings them back. */
  history?: readonly string[];
  /** Sends and stays on the page. The field takes this key for a line of its own, so the box handles it. */
  onStartAnother?: () => void;
  slash?: Omit<SlashContext, 'plan' | 'access'>;
  attachments?: {
    items: AgentAttachment[];
    onChange(change: (items: AgentAttachment[]) => AgentAttachment[]): void;
    /** The name of a chosen agent that takes none. */
    refusedBy?: string;
  };
}) {
  const phone = usePhone();
  const { spelling } = usePreferences();
  const localInput = useRef<HTMLDivElement>(null);
  const input = inputRef ?? localInput;
  const island = useRef<HTMLElement>(null);
  useGrowth(island, request ? '[data-dock]' : 'form');
  const [surface, setSurface] = useState<HTMLDivElement | null>(null);
  const optionsSlot = useRef<HTMLDivElement>(null);
  const accessSlot = useRef<HTMLDivElement>(null);
  // `/model` presses the same button the pointer would, once the menu has given focus back.
  const press = (slot: RefObject<HTMLDivElement | null>) => { requestAnimationFrame(() => slot.current?.querySelector('button')?.click()); };
  useImperativeHandle(modelOpener, () => () => press(optionsSlot), []);
  const commands = useSlashCommands({ ...slash, plan: plan?.disabled ? undefined : plan, access: access?.disabled ? undefined : access,
    draft, limit, onDraft, openModel: () => press(optionsSlot), openProject: () => { requestAnimationFrame(() => openProject?.()); }, openAccess: () => press(accessSlot) });
  const picker = useRef<HTMLInputElement>(null);
  // Focus goes to the end of what is already written.
  useEffect(() => {
    if (!focusOnMount || !input.current) return;
    fieldEnd(input.current);
  }, [focusOnMount, input]);
  const mentions = useFileMentions(files);
  const [problem, setProblem] = useState<AttachmentProblem>();
  const [reading, setReading] = useState(0);
  // Shift with the paste key keeps terminal output as text.
  const plain = useRef(false);
  const [recalled, setRecalled] = useState(-1);
  const [over, setOver] = useState(false);
  const [statusOpen, setStatusOpen] = useState(false);
  // More than one line takes the whole width, and the buttons drop to a row of their own.
  const line = useRef<HTMLDivElement>(null);
  const [stacked, setStacked] = useState(false);
  const [long, setLong] = useState(false);
  const [expanded, setExpanded] = useState(false);
  // Words that go on past either end of the field fade out, so they do not look cut off.
  const fades = useFades(undefined, input);
  const measure = () => {
    const field = input.current;
    // Hidden behind a request it has no size, and keeps the shape it had.
    if (!field || !line.current?.clientWidth) return;
    const several = Boolean(draft) && wraps(draft, field, line.current);
    setStacked(several);
    setLong(field.scrollHeight > 12 * parseFloat(getComputedStyle(document.documentElement).fontSize) + 4);
    if (!several) setExpanded(false);
    fades.measure();
  };
  const latestMeasure = useRef(measure);
  useLayoutEffect(() => {
    latestMeasure.current = measure;
    measure();
  });
  useEffect(() => {
    const observer = new ResizeObserver(() => latestMeasure.current());
    if (line.current) observer.observe(line.current);
    return () => observer.disconnect();
  }, [readOnly]);
  // A key or a click on its way when a plan arrives neither starts nor changes it.
  const [settled, setSettled] = useState<string>();
  const reviewId = review?.id;
  useEffect(() => {
    if (!reviewId) return;
    const timer = window.setTimeout(() => setSettled(reviewId), answerPause);
    return () => window.clearTimeout(timer);
  }, [reviewId]);
  const unsettled = Boolean(review && settled !== review.id);
  const start = () => {
    if (!review || review.disabled || unsettled || draft.trim()) return;
    // The button leaves with the plan.
    input.current?.focus();
    review.onStart();
  };
  const items = attachments?.items ?? [];
  const [readingAt, setReadingAt] = useState<number>();
  const read = readingAt === undefined ? undefined : items[readingAt];
  const previousCount = useRef(items.length);
  useLayoutEffect(() => {
    const start = previousCount.current;
    previousCount.current = items.length;
    if (!surface || items.length <= start || reducedMotion()) return;
    const easing = getComputedStyle(surface).getPropertyValue('--ease-out');
    for (const chip of Array.from(surface.querySelectorAll('.attachment-chip > :first-child')).slice(start)) {
      chip.animate([{ opacity: 0, transform: 'scale(0.94)' }, { opacity: 1, transform: 'none' }], { duration: 160, easing });
    }
  }, [items.length, surface]);
  const blocked = items.length > 0 && Boolean(attachments?.refusedBy);
  const attachable = attachments && !attachments.refusedBy;
  const additions = [
    ...(attachable ? [{ value: 'attach', label: 'Attach files', icon: <PaperclipIcon size={16} /> }] : []),
    ...(plan ? [{ value: 'plan', label: 'Plan mode', icon: <ListChecksIcon size={16} />,
      checked: plan.active, disabled: plan.disabled, separated: Boolean(attachable) }] : []),
    ...(ask ? [{ value: 'ask', label: 'Q&A mode', icon: <QuestionIcon size={16} />,
      checked: ask.active, disabled: ask.disabled, separated: Boolean(attachable && !plan) }] : []),
  ];
  const canSend = !disabled && !blocked && !reading && draft.length <= limit && Boolean(draft.trim() || items.length);
  async function attach(files: File[]) {
    if (!attachments || !files.length) return;
    if (attachments.refusedBy) {
      setProblem({ title: `${files[0]!.name} not attached`, text: `${attachments.refusedBy} does not take attachments.` });
      return;
    }
    setReading((count) => count + 1);
    const read = await readAttachments(files);
    setReading((count) => count - 1);
    attachments.onChange((current) => {
      const next = addAttachments(current, read);
      setProblem(next.problem);
      return next.items;
    });
    input.current?.focus();
  }
  useShortcut('composer.focus', () => input.current?.focus());
  useShortcut('composer.model', slash?.canChooseModel ? () => press(optionsSlot) : undefined);
  useShortcut('composer.project', slash?.canChooseProject ? openProject : undefined);
  const sendHint = useHint('composer.send');
  const pending = Boolean(sending);
  // Send and Stop trade places in view. The one a thread opens with is just there.
  const [swap, setSwap] = useState({ running: Boolean(stop), changed: false });
  if (swap.running !== Boolean(stop)) setSwap({ running: Boolean(stop), changed: true });
  const remaining = limit - draft.length;
  const verb = followUp === 'revise' ? 'Revise' : followUp === 'queue' ? 'Queue' : 'Steer';
  const doing = followUp === 'revise' ? 'Revising' : followUp === 'queue' ? 'Queueing' : 'Steering';
  // Return sends, so its key is the sign. Where it starts a new line instead, an arrow is.
  const SendIcon = phone || sendHint.aria !== 'Enter' ? ArrowUpIcon : CornerDownLeftIcon;
  const facts: Fact[] = [
    ...(blocked ? [{ id: 'blocked', tone: 'caution' as const, text: `${attachments!.refusedBy} does not take attachments. Remove them to send.` }]
      : problem ? [{ id: 'attachment', tone: 'danger' as const, name: problem.title, text: problem.text,
        remove: { label: 'Dismiss', run: () => { setProblem(undefined); input.current?.focus(); } } }] : []),
    ...(commands.feedback ? [commands.feedback] : []),
    ...(history && recalled >= 0 && draft === history[recalled] ? [{ id: 'history', tone: 'history' as const, name: 'History', text: `${recalled + 1} of ${history.length}` }] : []),
    ...given,
  ];
  const counted = remaining <= limit * 0.1;
  const count = counted && <span data-count="" aria-label={`${draft.length} of ${limit} characters`}
    className={`shrink-0 self-center px-1 text-xs tabular-nums ${remaining < 0 ? 'text-danger' : 'text-caution'}`}>{remaining < 0 ? `${-remaining} over` : `${remaining} left`}</span>;
  // A mode sits in a menu, so an active one stays in view.
  const mode = plan?.active ? { label: 'Plan', name: 'Turn off Plan mode', ...plan } : ask?.active ? { label: 'Q&A', name: 'Turn off Q&A mode', ...ask } : undefined;
  const controls = Boolean(access || mode || where || usage || options || counted && !stacked);
  return <div className={`session-composer conversation-column pb-3 ${request ? 'flex min-h-0 flex-col' : 'shrink-0'}`}>
    <section ref={island} aria-label="Message composer" className="composer-island @container flex min-h-0 min-w-0 flex-col">
      {request}
      <SlashMenu field={{ value: draft, onChange: onDraft, codec: mentionCodec, limit }} files={mentions} groups={commands.groups} overview={commands.overview} status={commands.status} anchor={surface} onOpenChange={commands.onOpenChange}>
      {/* Laid from the bottom, so that while it grows the row keeps its place and the top is what appears. */}
      <form className={`composer-form ${request ? 'hidden' : 'flex'} min-w-0 flex-col justify-end *:shrink-0`}
        // The empty parts of the box and its row are the field. An open panel is inside it too, so only these count.
        onClick={(event) => {
          if ((event.target as Element).matches('.composer-box, .composer-line, .composer-row, [data-space]')) input.current?.focus();
        }} onSubmit={(event) => {
        event.preventDefault();
        if (!canSend || unsettled) return;
        input.current?.focus();
        setExpanded(false);
        setProblem(undefined);
        onSend();
      }}
        onDragOver={(event) => {
          if (!event.dataTransfer.types.includes('Files')) return;
          event.preventDefault();
          setOver(true);
        }}
        onDragLeave={(event) => { if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setOver(false); }}
        onDrop={(event) => {
          setOver(false);
          if (!event.dataTransfer.files.length) return;
          event.preventDefault();
          void attach(Array.from(event.dataTransfer.files));
        }}>
        {lead && <div className="p-1">{lead}</div>}
        {facts.length > 0 && <ComposerStatus facts={facts} open={statusOpen} onOpen={setStatusOpen} />}
        {!readOnly && <>
          {setup && <div className="composer-setup pb-2">{setup}</div>}
          <div ref={setSurface} className="composer-box ui-squircle ui-focus-proxy relative rounded-surface bg-raised">
            {review?.plan}
            {items.length > 0 && <div className="px-2 pt-2">
              <AttachmentList items={items.map((item) => ({ kind: item.kind, name: item.name, size: attachmentBytes(item), ...(item.kind === 'image' && { thumbnail: item.thumbnail, selector: item.element?.selector }), ...(item.kind === 'text' && { errorsFrom: item.errors?.from, output: item.errors?.of === 'output', ...(item.terminal && { printed: { ...item.terminal, lines: countLines(item.text) } }) }) }))}
                onOpen={setReadingAt}
                onRemove={(index) => {
                  setProblem(undefined);
                  attachments!.onChange((current) => current.filter((_, at) => at !== index));
                  input.current?.focus();
                }} />
            </div>}
            <div ref={line} data-swapped={swap.changed || undefined} className={`composer-line flex min-w-0 items-end gap-x-1 gap-y-2 p-2 ${stacked ? 'flex-wrap' : ''}`}>
              {/* What it adds goes into the message, so it sits with it. */}
              {additions.length > 0 && <span className="contents [&>button]:enabled:hover:bg-selected!"><ActionMenu label="Add" hint={plan || ask ? 'Files and modes' : 'Attach files'} trigger={<PlusIcon size={16} />}
              side="top" align="start" items={additions}
              onAction={(value) => {
                if (value === 'attach') picker.current?.click();
                else if (value === 'plan') plan?.onChange(!plan.active);
                else if (value === 'ask') ask?.onChange(!ask.active);
              }} /></span>}
              {attachable && <input ref={picker} type="file" multiple hidden onChange={(event) => {
              void attach(Array.from(event.currentTarget.files ?? []));
              event.currentTarget.value = '';
            }} />}
              <SlashMenuInput ref={input} aria-label="Message" placeholder={placeholder} spellCheck={spelling}
                aria-keyshortcuts={canSend ? sendHint.aria : undefined} data-expanded={expanded || undefined} {...fades.edges} onScroll={fades.measure}
                onPasteCapture={(event) => {
                  const files = Array.from(event.clipboardData.files);
                  const words = event.clipboardData.getData('text/plain');
                  const printed = attachable && !plain.current && copiedFromTerminal(words);
                  if (printed) {
                    event.preventDefault();
                    event.stopPropagation();
                    const added = outputAttachment(printed);
                    const placed = placeOutput(items, added);
                    setProblem(placed.problem);
                    if (!placed.problem) attachments.onChange((current) => placeOutput(current, added).items);
                    return;
                  }
                  // Some apps put a picture of the copied text beside it. A copied file only brings its own name.
                  if (!attachments || !files.length || (words && !files.some(({ name }) => words.includes(name)))) return;
                  event.preventDefault();
                  event.stopPropagation();
                  void attach(files);
                }}
                onKeyUpCapture={(event) => { if (event.key === 'Shift') plain.current = false; }}
                onKeyDownCapture={(event) => {
                  plain.current = event.shiftKey;
                  if (event.defaultPrevented || event.nativeEvent.isComposing || (commands.open && event.key === 'Enter')) return;
                  if ((event.key === 'ArrowUp' || event.key === 'ArrowDown') && history?.length && !commands.open
                    && !event.shiftKey && !event.altKey && !event.ctrlKey && !event.metaKey) {
                    const step = stepHistory(history, draft, recalled, event.key);
                    if (step) {
                      event.preventDefault();
                      event.stopPropagation();
                      setRecalled(step.at);
                      onDraft(step.draft);
                    }
                    return;
                  }
                  // A phone's keyboard has no Shift and Return together, so Return starts a line there and the button sends.
                  if (phone && event.key === 'Enter') return;
                  if (review && !draft.trim() && event.key === 'Enter' && (event.metaKey || event.ctrlKey)) {
                    event.preventDefault();
                    event.stopPropagation();
                    if (!event.repeat) start();
                    return;
                  }
                  if (onStartAnother && isShortcut('composer.startAnother', event.nativeEvent)) {
                    event.preventDefault();
                    event.stopPropagation();
                    if (canSend && !event.repeat) onStartAnother();
                    return;
                  }
                  if (isShortcut('composer.send', event.nativeEvent)) {
                    event.preventDefault();
                    event.stopPropagation();
                    if (canSend && !event.repeat) event.currentTarget.closest('form')?.requestSubmit();
                  }
                }} className={`composer-field fades min-h-6 min-w-0 py-0! text-chat ${stacked ? '-order-1 mt-1 basis-full px-2!' : `flex-1 self-center ${additions.length ? 'px-0!' : 'px-2!'}`}`} />
              {stacked && <span data-space="" className="min-w-0 flex-1 self-stretch" />}
              {stacked && count}
              {stacked && (long || expanded) && <span data-expand="" className="contents [&>button]:enabled:hover:bg-selected!"><IconButton label={expanded ? 'Collapse message' : 'Expand message'} aria-expanded={expanded}
                onClick={() => { setExpanded(!expanded); input.current?.focus(); }}>{expanded ? <CollapseIcon size={16} /> : <ExpandIcon size={16} />}</IconButton></span>}
              {stop}
              {/* While a reply runs the button says what sending does to it, once there is something to send. */}
              {review && !draft.trim() && <Button type="button" variant="primary" data-agent-confirm={review.description} aria-keyshortcuts="Meta+Enter Control+Enter" disabled={review.disabled} aria-disabled={review.disabled || unsettled}
                className="composer-send shrink-0" onClick={start}>Start<span aria-hidden="true" className="key-hint flex items-center opacity-60"><AllowKeys /></span></Button>}
              {stop ? followUp && (canSend || pending) && <Button type="submit" variant="primary" disabled={!canSend} aria-disabled={!canSend || unsettled} aria-keyshortcuts={sendHint.aria} className="composer-send ui-feedback shrink-0">
                {pending ? <><Spinner /><span role="status">{doing}</span></>
                  : <>{verb}{sendHint.aria === 'Enter' && <CornerDownLeftIcon size={12} className="key-hint opacity-60" />}</>}
              </Button> : <Tooltip text="Send" shortcut={sendHint.text}><Button type="submit" aria-label="Send message" aria-keyshortcuts={sendHint.aria}
                variant={canSend ? 'primary' : 'secondary'} disabled={!canSend} className="composer-send size-control shrink-0 p-0!">
                {pending ? <Spinner /> : <SendIcon size={16} />}
              </Button></Tooltip>}
            </div>
            {attachable && <div aria-hidden={!over} data-over={over} className="drop-target pointer-events-none absolute inset-0 flex items-center justify-center gap-2 rounded-[inherit] border border-dashed border-ink bg-raised text-ui font-medium">
              <PaperclipIcon size={16} /> Drop to attach
            </div>}
          </div>
          {controls && <div className="composer-row flex min-w-0 items-center gap-1 px-2 pt-1">
            <div ref={accessSlot} className="contents">{access && <AccessSelect {...access} />}</div>
            {mode && <Tooltip text={mode.name}><BaseButton type="button" aria-label={mode.name} disabled={mode.disabled}
              className="ui-chip ui-press shrink-0 bg-info-soft! text-info! disabled:opacity-60" onClick={() => { input.current?.focus(); mode.onChange(false); }}>
              {/* In an element of its own, or the button counts as one with only an icon. */}
              <span>{mode.label}</span><XIcon size={12} />
            </BaseButton></Tooltip>}
            {where}
            <span data-space="" className="min-w-0 flex-1 self-stretch" />
            {!stacked && count}
            {usage}
            <div ref={optionsSlot} className="contents">{options}</div>
          </div>}
        </>}
      </form>
      </SlashMenu>
    </section>
    {/* Outside the form, which would take its Save for sending. */}
    {read?.kind === 'text' && <AttachmentTextDialog name={read.name} text={read.text} onClose={() => setReadingAt(undefined)} onSave={(text) => {
      attachments!.onChange((current) => current.map((item) => item === read ? { ...read, text } : item));
      setReadingAt(undefined);
    }} />}
  </div>;
}
