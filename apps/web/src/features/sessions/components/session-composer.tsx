import { useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import type { ReactNode, RefObject } from 'react';
import { ActionMenu, Keycaps, ArrowUpIcon, BaseButton, Button, ClockIcon, CornerDownLeftIcon, ListChecksIcon, PaperclipIcon, PlusIcon, QuestionIcon,
  SlashMenu, SlashMenuInput, StopIcon, XIcon, Notice } from '@yokai/ui';
import { attachmentBytes } from '@yokai/workbench-contract';
import type { AgentAttachment, WorkspaceScope } from '@yokai/workbench-contract';
import { mentionCodec } from '../data/mention-codec';
import { useFileMentions } from '../data/use-file-mentions';
import { stepHistory } from '../data/prompt-history';
import { addAttachments, readAttachments } from '../data/read-attachments';
import type { AttachmentProblem } from '../data/read-attachments';
import { AttachmentList } from './attachment-list';
import { isShortcut, useHint, useShortcut } from '../../shortcuts';
import { AccessSelect, accessOptions } from './access-select';
import type { AccessChoice } from './access-select';
import { useSlashCommands } from './use-slash-commands';
import type { SlashContext } from './use-slash-commands';
import { usePhone } from '../../../platform/client';
import { useComposerMotion } from '../../../app/workbench-motion';
import { reducedMotion } from '../../../app/motion';

export function SessionComposer({ draft, onDraft, onSend, disabled, limit, placeholder, context, access, options, plan, ask, feedback, top, folders, request, activeControl, followUp, sending, focusOnMount, inputRef, slash, attachments, files, history }: {
  draft: string;
  onDraft(value: string): void;
  onSend(): void;
  disabled?: boolean;
  limit: number;
  placeholder: string;
  context?: ReactNode;
  /** What the agent may do without asking. Its chip stays outside the options slot, whose first button `/model` presses. */
  access?: AccessChoice;
  options?: ReactNode;
  /** Plan mode, for an agent that can plan first. */
  plan?: { active: boolean; disabled?: boolean; onChange(active: boolean): void };
  /** A mode that answers without editing files or running commands. It and Plan are never on together. */
  ask?: { active: boolean; disabled?: boolean; onChange(active: boolean): void };
  feedback?: ReactNode;
  /** Rows about the running turn, at the top of the message box. */
  top?: ReactNode;
  /** The folder row of a project with several, above the field. */
  folders?: ReactNode;
  /** A card to answer first. It takes the place of the message box, which keeps its draft and comes back after. */
  request?: ReactNode;
  activeControl?: ReactNode;
  /** What pressing send does while a turn runs. */
  followUp?: 'steer' | 'queue';
  sending?: boolean;
  focusOnMount?: boolean;
  inputRef?: RefObject<HTMLDivElement | null>;
  /** The folders `@` searches. */
  files?: WorkspaceScope;
  /** Earlier prompts of this thread, newest first. Up in an empty field brings them back. */
  history?: readonly string[];
  slash?: Omit<SlashContext, 'plan' | 'access'>;
  attachments?: {
    items: AgentAttachment[];
    onChange(change: (items: AgentAttachment[]) => AgentAttachment[]): void;
    /** The name of a chosen agent that takes none. */
    refusedBy?: string;
  };
}) {
  const phone = usePhone();
  const localInput = useRef<HTMLDivElement>(null);
  const input = inputRef ?? localInput;
  useComposerMotion(input);
  const [surface, setSurface] = useState<HTMLFormElement | null>(null);
  const contextSlot = useRef<HTMLDivElement>(null);
  const optionsSlot = useRef<HTMLDivElement>(null);
  const accessSlot = useRef<HTMLDivElement>(null);
  // `/model` and `/project` press the same chip the pointer would, once the menu has given focus back.
  const press = (slot: RefObject<HTMLDivElement | null>) => { requestAnimationFrame(() => slot.current?.querySelector('button')?.click()); };
  const commands = useSlashCommands({ ...slash, plan: plan?.disabled ? undefined : plan, access: access?.disabled ? undefined : access,
    draft, limit, onDraft, openModel: () => press(optionsSlot), openProject: () => press(contextSlot), openAccess: () => press(accessSlot) });
  const picker = useRef<HTMLInputElement>(null);
  // Focus goes to the end of what is already written.
  useEffect(() => {
    if (!focusOnMount || !input.current) return;
    input.current.focus();
    window.getSelection()?.selectAllChildren(input.current);
    window.getSelection()?.collapseToEnd();
  }, [focusOnMount, input]);
  const mentions = useFileMentions(files);
  const [problem, setProblem] = useState<AttachmentProblem>();
  const [reading, setReading] = useState(0);
  const [recalled, setRecalled] = useState(-1);
  const [over, setOver] = useState(false);
  const items = attachments?.items ?? [];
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
    ...(access ? [{ value: 'access', label: 'Access', disabled: access.disabled, separated: Boolean(attachable || plan || ask),
      choices: { value: access.value, options: accessOptions(access.asks), onChoose: (level: string) => access.onChange(level as AccessChoice['value']) } }] : []),
  ];
  const addable = additions.length > 0;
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
  useShortcut('composer.project', slash?.canChooseProject ? () => press(contextSlot) : undefined);
  const sendHint = useHint('composer.send');
  const hintId = useId();
  const pending = Boolean(sending);
  const showEnter = !phone && sendHint.aria === 'Enter';
  const showHint = pending || !phone && (followUp ? !reading && !disabled && !blocked : !activeControl && canSend && !showEnter && sendHint.text);
  const shortcut = sendHint.text;
  const island = useRef<HTMLElement>(null);
  const shape = useRef({ asked: false, height: 0 });
  // A phone's box holds the request too, and grows or shrinks into it.
  useLayoutEffect(() => {
    const box = island.current;
    if (!box || !phone) return;
    const before = shape.current;
    shape.current = { asked: Boolean(request), height: box.offsetHeight };
    if (before.height && before.asked !== shape.current.asked && !reducedMotion()) {
      box.animate([{ height: before.height + 'px' }, { height: box.offsetHeight + 'px' }], { duration: 380, easing: 'cubic-bezier(0.32, 0.72, 0, 1)' });
    }
  });
  const where = context && <div ref={contextSlot} role="group" aria-label="Where it runs" className="flex min-w-0 max-w-full items-center gap-1">{context}</div>;
  const choices = <>
    {/* The switch sits in a menu, so an active plan stays in view here. */}
    {plan?.active && <BaseButton type="button" aria-label="Turn off Plan mode" disabled={plan.disabled}
      className="ui-chip ui-press text-info enabled:hover:bg-raised disabled:opacity-60"
      onClick={() => { input.current?.focus(); plan.onChange(false); }}>
      <ListChecksIcon size={16} /><span className="ui-chip-words">Plan</span><XIcon size={12} />
    </BaseButton>}
    {ask?.active && <BaseButton type="button" aria-label="Turn off Q&A mode" disabled={ask.disabled}
      className="ui-chip ui-press text-info enabled:hover:bg-raised disabled:opacity-60"
      onClick={() => { input.current?.focus(); ask.onChange(false); }}>
      <QuestionIcon size={16} /><span className="ui-chip-words">Q&amp;A</span><XIcon size={12} />
    </BaseButton>}
    <div ref={accessSlot} className="contents">{access && <AccessSelect {...access} />}</div>
    <div ref={optionsSlot} className="contents">{options}</div>
  </>;
  return <div className={`session-composer conversation-column pb-3 ${request ? 'flex min-h-0 flex-col' : 'shrink-0'}`}>
    <div className="composer-notices shrink-0">
      {feedback}
      {commands.feedback}
      {history && recalled >= 0 && draft === history[recalled] && <div role="status" className="flex h-6 items-center gap-2 px-2 text-caption text-muted">
        <ClockIcon size={16} />History {recalled + 1} of {history.length}
      </div>}
    </div>
    <section ref={island} aria-label="Message composer" className="composer-island @container flex min-h-0 min-w-0 flex-col gap-2">
      {request}
      <SlashMenu field={{ value: draft, onChange: onDraft, codec: mentionCodec, limit }} files={mentions} groups={commands.groups} overview={commands.overview} status={commands.status} anchor={surface} onOpenChange={commands.onOpenChange}>
      <form ref={setSurface} hidden={Boolean(request)} className="composer-box ui-squircle ui-focus-proxy relative min-w-0 rounded-surface border border-solid border-line bg-sidebar" onSubmit={(event) => {
        event.preventDefault();
        if (!canSend) return;
        input.current?.focus();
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
        {top && <div className="rule-b grid grid-cols-[minmax(0,1fr)] p-1 text-xs">{top}</div>}
        {folders}
        {items.length > 0 && <div className="px-2 pt-2">
          <AttachmentList items={items.map((item) => ({ kind: item.kind, name: item.name, size: attachmentBytes(item), ...(item.kind === 'image' && { thumbnail: item.thumbnail }) }))}
            onRemove={(index) => {
              setProblem(undefined);
              attachments!.onChange((current) => current.filter((_, at) => at !== index));
              input.current?.focus();
            }} />
        </div>}
        <div className={`flex min-w-0 flex-wrap items-end gap-x-2 gap-y-1 p-2 ${addable || phone ? '' : 'ps-0'}`}>
        {phone && where && <div className="-order-2 min-w-0 basis-full">{where}</div>}
        {addable && <ActionMenu label="Add" hint={plan || ask || access ? 'Files, mode and access' : 'Attach files'} trigger={<PlusIcon size={16} />}
          size="main" side="top" align="start" items={additions}
          onAction={(value) => {
            if (value === 'attach') picker.current?.click();
            else if (value === 'plan') plan?.onChange(!plan.active);
            else if (value === 'ask') ask?.onChange(!ask.active);
          }} />}
        {attachable && <input ref={picker} type="file" multiple hidden onChange={(event) => {
          void attach(Array.from(event.currentTarget.files ?? []));
          event.currentTarget.value = '';
        }} />}
        <SlashMenuInput ref={input} aria-label="Message" placeholder={placeholder}
          aria-describedby={showHint ? hintId : undefined} aria-keyshortcuts={(showHint || (canSend && showEnter)) && !pending ? sendHint.aria : undefined}
          onPasteCapture={(event) => {
            const files = Array.from(event.clipboardData.files);
            const words = event.clipboardData.getData('text/plain');
            // Some apps put a picture of the copied text beside it. A copied file only brings its own name.
            if (!attachments || !files.length || (words && !files.some(({ name }) => words.includes(name)))) return;
            event.preventDefault();
            event.stopPropagation();
            void attach(files);
          }}
          onKeyDownCapture={(event) => {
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
            if (isShortcut('composer.send', event.nativeEvent)) {
              event.preventDefault();
              event.stopPropagation();
              if (canSend && !event.repeat) event.currentTarget.closest('form')?.requestSubmit();
            }
          }} className={`max-h-40 min-w-0 ${phone ? '-order-1 min-h-control basis-full px-2 py-2 text-chat' : `${addable ? 'px-1' : 'px-4'} min-h-8 flex-1 py-1.5 text-ui leading-5`}`} />
        {showHint && <span id={hintId} className={`order-last flex basis-full items-center gap-2 text-caption text-muted ${addable ? 'ps-11' : 'ps-4'} @lg:order-none @lg:h-8 @lg:basis-auto @lg:ps-0`}>
          {pending ? <span role="status">{followUp === 'queue' ? 'Queueing' : 'Steering'}</span> : shortcut ? <>
            <Keycaps keys={shortcut} />
            <span className="sr-only">{sendHint.aria}</span>
            {followUp ? `to ${followUp}` : 'to send'}
          </> : 'Set a Send message shortcut in Settings to steer.'}
        </span>}
        {phone && <div className="composer-choices flex min-w-0 flex-1 items-center">{choices}</div>}
        <div className="flex h-main shrink-0 items-center gap-2">
          {draft.length >= limit * 0.9 && <span aria-label={`${draft.length} of ${limit} characters`}
            className="text-xs tabular-nums text-muted">{draft.length}/{limit}</span>}
          <div className="composer-action relative grid size-main place-items-center" data-running={Boolean(activeControl)}>
            <Button type="submit" aria-label="Send message" aria-keyshortcuts={sendHint.aria}
              variant="action" disabled={!canSend || Boolean(activeControl)} inert={Boolean(activeControl)} aria-hidden={Boolean(activeControl)}
              className="send-symbol absolute enabled:border-transparent enabled:bg-primary-hover enabled:text-on-primary enabled:hover:bg-primary!">
              {showEnter ? <CornerDownLeftIcon size={16} /> : <ArrowUpIcon size={16} />}
            </Button>
            {activeControl}
            <span aria-hidden="true" className="stop-symbol pointer-events-none absolute text-danger"><StopIcon size={16} /></span>
          </div>
        </div>
        </div>
        {attachable && <div aria-hidden={!over} data-over={over} className="drop-target pointer-events-none absolute inset-0 flex items-center justify-center gap-2 rounded-[inherit] border border-dashed border-ink bg-sidebar/95 text-ui font-medium">
          <PaperclipIcon size={16} /> Drop to attach
        </div>}
      </form>
      </SlashMenu>
      {blocked ? <Notice form="line" tone="caution" role="alert" className="px-2">{attachments!.refusedBy} does not take attachments. Remove them to send.</Notice>
        : problem && <Notice form="line" className="px-2" title={problem.title}>{problem.text}</Notice>}
      {/* Where it runs stays together, and so does how it works, when the row wraps. */}
      {!phone && <div className="flex min-w-0 shrink-0 flex-wrap items-center justify-between gap-x-4 gap-y-1 px-1">{where}
        <div role="group" aria-label="How it works" className="ms-auto flex min-w-0 flex-wrap items-center justify-end gap-1">{choices}</div>
      </div>}
    </section>
  </div>;
}
