import { useRef } from 'react';
import type { ReactNode, RefObject } from 'react';
import { ArrowUpIcon, Button, Textarea } from '@yokai/ui';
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
  const shortcut = nativeTrafficLights ? '⌘ ↵' : 'Ctrl ↵';
  return <div className="mx-auto w-full max-w-2xl shrink-0 px-4 pt-1.5 pb-3 sm:px-5 md:px-8">
    {feedback}
    <section aria-label="Message composer"
      className="ui-input-shell ui-focus-proxy ui-translucent-surface @container shadow-overlay">
      <form onSubmit={(event) => {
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
          }} className="max-h-40 min-h-11 px-3.5 pt-3 pb-1.5 text-sm leading-5 placeholder:text-subtle [field-sizing:content]" />
        <div className="flex min-w-0 flex-wrap items-end justify-end gap-x-2 gap-y-1 px-2 pb-2">
          {context && <div className="mr-auto flex min-h-8 min-w-0 max-w-full items-center">{context}</div>}
          <div className="ml-auto flex min-w-0 max-w-full items-end justify-end gap-2">
            {(options || hasSkills) && <div className="flex min-h-8 min-w-0 flex-wrap items-center justify-end gap-1">
              {hasSkills && projectId && <ProjectSkillPicker key={projectId} projectId={projectId} draft={draft}
                limit={limit} disabled={disabled} onDraft={onDraft} />}
              {options}
            </div>}
            <div className="flex h-8 shrink-0 items-center gap-1.5">
              {draft.length >= limit * 0.9 && <span aria-label={`${draft.length} of ${limit} characters`}
                className="text-xs tabular-nums text-muted">{draft.length}/{limit}</span>}
              {activeControl ?? <>
                {canSend && <kbd aria-hidden="true" className="hidden border-0 bg-transparent font-sans text-[11px] whitespace-nowrap text-muted @lg:inline">{shortcut}</kbd>}
                <Button type="submit" aria-label="Send message" aria-keyshortcuts="Meta+Enter Control+Enter"
                  variant="contrast" disabled={!canSend}>
                  <ArrowUpIcon size={16} strokeWidth={2} />
                </Button>
              </>}
            </div>
          </div>
        </div>
      </form>
    </section>
  </div>;
}
