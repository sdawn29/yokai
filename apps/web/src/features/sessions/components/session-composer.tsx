import { useRef } from 'react';
import type { ReactNode, RefObject } from 'react';
import { ArrowUpIcon, Button, Textarea, CommandIcon, CornerDownLeftIcon } from '@yokai/ui';
import { ProjectSkillPicker } from './project-skill-picker';
import { nativeTrafficLights, workbenchClient } from '../../../platform/client';

export function SessionComposer({ draft, onDraft, onSend, disabled, limit, placeholder, context, options, feedback, activeControl, focusOnMount, projectId, inputRef }: {
  draft: string;
  onDraft(value: string): void;
  onSend(): void;
  disabled?: boolean;
  limit: number;
  placeholder: string;
  context?: ReactNode;
  options?: ReactNode;
  feedback?: ReactNode;
  activeControl?: ReactNode;
  focusOnMount?: boolean;
  projectId?: string;
  inputRef?: RefObject<HTMLTextAreaElement | null>;
}) {
  const localInput = useRef<HTMLTextAreaElement>(null);
  const input = inputRef ?? localInput;
  const canSend = !disabled && draft.length <= limit && Boolean(draft.trim());
  const hasSkills = workbenchClient.mode === 'desktop' && Boolean(projectId);
  const hint = canSend && !activeControl && <kbd aria-hidden="true" className="hidden items-center gap-1 border-0 bg-transparent font-sans text-caption whitespace-nowrap text-subtle @lg:inline-flex">
    {nativeTrafficLights ? <CommandIcon size={11} /> : 'Ctrl'}<CornerDownLeftIcon size={11} /> to send
  </kbd>;
  // The box holds only the message and Send; the project and model choices sit as pills under it.
  return <div className="mx-auto w-full max-w-2xl shrink-0 px-4 pt-1.5 pb-3 sm:px-5 md:px-8">
    {feedback}
    <section aria-label="Message composer" className="@container grid gap-2">
      <form className="ui-input-shell ui-focus-proxy flex min-w-0 items-end gap-2 border border-solid border-line bg-sidebar p-2 ps-0" onSubmit={(event) => {
        event.preventDefault();
        if (!canSend) return;
        input.current?.focus();
        onSend();
      }}>
        <Textarea ref={input} surface="embedded" aria-label="Message" placeholder={placeholder} autoFocus={focusOnMount}
          rows={1} maxLength={limit} value={draft} onValueChange={onDraft}
          onKeyDown={(event) => {
            if (!event.nativeEvent.isComposing && event.key === 'Enter' && (event.metaKey || event.ctrlKey)) {
              event.preventDefault();
              if (canSend) event.currentTarget.form?.requestSubmit();
            }
          }} className="max-h-40 min-h-8 min-w-0 flex-1 px-4 py-1.5 text-ui leading-5 placeholder:text-subtle [field-sizing:content]" />
        <div className="flex h-8 shrink-0 items-center gap-1.5">
          {draft.length >= limit * 0.9 && <span aria-label={`${draft.length} of ${limit} characters`}
            className="text-xs tabular-nums text-muted">{draft.length}/{limit}</span>}
          {activeControl ?? <Button type="submit" aria-label="Send message" aria-keyshortcuts="Meta+Enter Control+Enter"
            variant="action" disabled={!canSend}>
            <ArrowUpIcon size={16} strokeWidth={2} />
          </Button>}
        </div>
      </form>
      <div className="flex min-w-0 flex-wrap items-center gap-x-1.5 gap-y-1 px-1">
        {context && <div className="flex min-w-0 max-w-full items-center">{context}</div>}
        {hasSkills && projectId && <ProjectSkillPicker key={projectId} projectId={projectId} draft={draft}
          limit={limit} disabled={disabled} onDraft={onDraft} />}
        <span className="flex-1" />
        {hint}
        {options}
      </div>
    </section>
  </div>;
}
