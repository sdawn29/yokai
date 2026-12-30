import { useRef } from 'react';
import type { ReactNode } from 'react';
import { Button, IconButton, Input, PlusIcon, Textarea, XIcon } from '@yokai/ui';
import { environmentLimits } from '@yokai/workbench-contract';
import type { DraftAction, EnvironmentDraft } from '../model/environment-draft';

/** The words of a setting with its control at the end, and what it holds on a line below. */
function Part({ label, description, control, children }: { label: string; description: string; control: ReactNode; children?: ReactNode }) {
  return <li className="grid min-w-0 gap-2 py-2">
    <div className="flex min-w-0 items-center gap-3">
      <span className="grid min-w-0 flex-1">
        <span className="text-ui font-medium">{label}</span>
        <span className="text-xs text-muted">{description}</span>
      </span>
      {control}
    </div>
    {children}
  </li>;
}

/** What a project's new worktrees get and the commands its threads offer. Each part has a field only once it is added. */
export function EnvironmentFields({ value, disabled = false, onChange, onDone }: {
  value: EnvironmentDraft;
  disabled?: boolean;
  onChange(value: EnvironmentDraft): void;
  /** A field was left, or a part was taken away. */
  onDone?(value: EnvironmentDraft): void;
}) {
  const list = useRef<HTMLUListElement>(null);
  const focus = (selector: string) => requestAnimationFrame(() => list.current?.querySelector<HTMLElement>(selector)?.focus());
  const change = (patch: Partial<EnvironmentDraft>) => onChange({ ...value, ...patch });
  const edit = (id: number, patch: Partial<DraftAction>) => change({ actions: value.actions.map((action) => action.id === id ? { ...action, ...patch } : action) });
  function remove(patch: Partial<EnvironmentDraft>, next: string) {
    change(patch);
    onDone?.({ ...value, ...patch });
    focus(`[data-add=${next}]`);
  }
  /** Adds the part, or takes it away, from the same place. */
  const toggle = (key: 'devServer' | 'setup' | 'files', name: string) => value[key] === undefined
    ? <Button type="button" variant="secondary" data-add={key} disabled={disabled} aria-label={`Add ${name}`}
      onClick={() => { change({ [key]: '' }); focus(`[data-field=${key}]`); }}><PlusIcon size={16} />Add</Button>
    : <IconButton label={`Remove ${name}`} disabled={disabled} onClick={() => remove({ [key]: undefined }, key)}><XIcon size={16} /></IconButton>;

  return <ul ref={list} role="list" aria-label="Environment" className="ui-dividers m-0 list-none p-0" onBlur={() => onDone?.(value)}>
    <Part label="Dev server" description="Starts this project. Worktrees get a free port in $PORT" control={toggle('devServer', 'dev server')}>
      {value.devServer !== undefined && <Input data-field="devServer" aria-label="Dev server" maxLength={environmentLimits.command} value={value.devServer} disabled={disabled} spellCheck={false} autoComplete="off" placeholder="pnpm dev"
        className="ui-input min-h-8 w-full px-3 py-1 font-mono! text-xs!" onValueChange={(devServer) => change({ devServer })} />}
    </Part>
    <Part label="Setup script" description="Runs in each new worktree" control={toggle('setup', 'setup script')}>
      {value.setup !== undefined && <Textarea data-field="setup" aria-label="Setup script" rows={2} maxLength={environmentLimits.setup} value={value.setup} disabled={disabled}
        spellCheck={false} placeholder="pnpm install" className="min-h-0! max-h-40 overflow-y-auto field-sizing-content font-mono! text-xs!" onValueChange={(setup) => change({ setup })} />}
    </Part>
    <Part label="Files to copy" description="Ignored by Git, such as .env" control={toggle('files', 'files to copy')}>
      {value.files !== undefined && <Input data-field="files" aria-label="Files to copy" value={value.files} disabled={disabled} spellCheck={false} autoComplete="off" placeholder=".env.local"
        className="ui-input min-h-8 w-full px-3 py-1 font-mono! text-xs!" onValueChange={(files) => change({ files })} />}
    </Part>
    <Part label="Actions" description="Commands to run from a thread"
      control={<Button type="button" variant="secondary" data-add="action" disabled={disabled || value.actions.length >= environmentLimits.actions} aria-label="Add action" onClick={() => {
        const id = Math.max(0, ...value.actions.map((action) => action.id)) + 1;
        change({ actions: [...value.actions, { id, name: '', command: '' }] });
        focus(`[data-field=action-${id}]`);
      }}><PlusIcon size={16} />Add</Button>}>
      {value.actions.length > 0 && <div className="grid gap-2">
        {value.actions.map(({ id, name, command }) => <div key={id} role="group" aria-label={name || 'New action'}
          className="grid min-w-0 grid-cols-[minmax(0,1fr)_--spacing(7)] items-center gap-2 @md:grid-cols-[--spacing(36)_minmax(0,1fr)_--spacing(7)]">
          <Input data-field={`action-${id}`} aria-label="Action name" placeholder="Test" maxLength={environmentLimits.actionName} value={name} disabled={disabled} autoComplete="off"
            className="ui-input min-h-8 w-full px-3 py-1" onValueChange={(next) => edit(id, { name: next })} />
          <Input aria-label="Command" placeholder="pnpm test" maxLength={environmentLimits.command} value={command} disabled={disabled} spellCheck={false} autoComplete="off"
            className="ui-input min-h-8 w-full px-3 py-1 font-mono! text-xs! @max-md:row-start-2" onValueChange={(next) => edit(id, { command: next })} />
          <IconButton label={`Remove ${name || 'action'}`} disabled={disabled}
            onClick={() => remove({ actions: value.actions.filter((action) => action.id !== id) }, 'action')}><XIcon size={16} /></IconButton>
        </div>)}
      </div>}
    </Part>
  </ul>;
}
