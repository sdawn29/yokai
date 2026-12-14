import { useRef, useState } from 'react';
import type { ReactNode, RefObject } from 'react';
import { ArrowUpIcon, Button, SlashMenu, SlashMenuInput } from '@yokai/ui';
import { isShortcut, useHint, useShortcut } from '../../shortcuts';
import { useSlashCommands } from './use-slash-commands';
import type { SlashContext } from './use-slash-commands';

export function SessionComposer({ draft, onDraft, onSend, disabled, limit, placeholder, context, mode, options, feedback, activeControl, focusOnMount, inputRef, slash }: {
  draft: string;
  onDraft(value: string): void;
  onSend(): void;
  disabled?: boolean;
  limit: number;
  placeholder: string;
  context?: ReactNode;
  /** The permission mode chip. It stays outside the options slot, whose first button `/model` presses. */
  mode?: ReactNode;
  options?: ReactNode;
  feedback?: ReactNode;
  activeControl?: ReactNode;
  focusOnMount?: boolean;
  inputRef?: RefObject<HTMLTextAreaElement | null>;
  slash?: SlashContext;
}) {
  const localInput = useRef<HTMLTextAreaElement>(null);
  const input = inputRef ?? localInput;
  const [surface, setSurface] = useState<HTMLFormElement | null>(null);
  const contextSlot = useRef<HTMLDivElement>(null);
  const optionsSlot = useRef<HTMLDivElement>(null);
  // `/model` and `/project` press the same chip the pointer would, once the menu has given focus back.
  const press = (slot: RefObject<HTMLDivElement | null>) => { requestAnimationFrame(() => slot.current?.querySelector('button')?.click()); };
  const commands = useSlashCommands({ ...slash, draft, limit, onDraft, openModel: () => press(optionsSlot), openProject: () => press(contextSlot) });
  const canSend = !disabled && draft.length <= limit && Boolean(draft.trim());
  useShortcut('composer.focus', () => input.current?.focus());
  useShortcut('composer.model', slash?.canChooseModel ? () => press(optionsSlot) : undefined);
  useShortcut('composer.project', slash?.canChooseProject ? () => press(contextSlot) : undefined);
  const sendHint = useHint('composer.send');
  const hint = canSend && !activeControl && sendHint.text && <kbd aria-hidden="true" className="hidden border-0 bg-transparent font-sans text-caption whitespace-nowrap text-subtle @lg:inline">
    {sendHint.text} to send
  </kbd>;
  // The box holds only the message and Send; the project and model choices sit as chips under it.
  return <div className="mx-auto w-full max-w-2xl shrink-0 px-4 pt-1.5 pb-3 sm:px-5 md:px-8">
    {feedback}
    {commands.feedback}
    <section aria-label="Message composer" className="@container grid gap-2">
      <SlashMenu groups={commands.groups} status={commands.status} anchor={surface} onOpenChange={commands.onOpenChange}>
      <form ref={setSurface} className="ui-input-shell ui-focus-proxy flex min-w-0 items-end gap-2 border border-solid border-line bg-sidebar p-2 ps-0" onSubmit={(event) => {
        event.preventDefault();
        if (!canSend) return;
        input.current?.focus();
        onSend();
      }}>
        <SlashMenuInput ref={input} aria-label="Message" placeholder={placeholder} autoFocus={focusOnMount}
          rows={1} maxLength={limit} value={draft} onChange={(event) => onDraft(event.currentTarget.value)}
          onKeyDown={(event) => {
            if (!event.nativeEvent.isComposing && isShortcut('composer.send', event.nativeEvent)) {
              event.preventDefault();
              if (canSend) event.currentTarget.form?.requestSubmit();
            }
          }} className="max-h-40 min-h-8 min-w-0 flex-1 px-4 py-1.5 text-ui leading-5 placeholder:text-subtle [field-sizing:content]" />
        <div className="flex h-8 shrink-0 items-center gap-1.5">
          {draft.length >= limit * 0.9 && <span aria-label={`${draft.length} of ${limit} characters`}
            className="text-xs tabular-nums text-muted">{draft.length}/{limit}</span>}
          {activeControl ?? <Button type="submit" aria-label="Send message" aria-keyshortcuts={sendHint.aria}
            variant="action" disabled={!canSend}>
            <ArrowUpIcon size={16} weight="bold" />
          </Button>}
        </div>
      </form>
      </SlashMenu>
      <div className="flex min-w-0 flex-wrap items-center gap-x-1.5 gap-y-1 px-1">
        {context && <div ref={contextSlot} className="flex min-w-0 max-w-full items-center">{context}</div>}
        <span className="flex-1" />
        {hint}
        {mode}
        <div ref={optionsSlot} className="contents">{options}</div>
      </div>
    </section>
  </div>;
}
