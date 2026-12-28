import { Keycaps } from '../keycaps/keycaps';
import { Field, FieldError, FieldLabel } from '@ui-sdk/react/field';
import { Input as SdkInput } from '@ui-sdk/react/input';
import { Textarea as SdkTextarea } from '@ui-sdk/react/textarea';
import type { ComponentProps } from 'react';
import { CircleXIcon, SearchIcon } from '../icons';

/** The line form of Notice, tied to its field by the SDK. */
function FieldNotice({ children }: { children: string }) {
  return <FieldError role="alert" className="flex items-start gap-1 text-xs text-danger">
    <CircleXIcon size={12} className="mt-[3px] shrink-0" /><span className="min-w-0 wrap-anywhere">{children}</span>
  </FieldError>;
}

export function TextField({ label, error, className, ...props }: ComponentProps<typeof SdkInput> & { label: string; error?: string }) {
  return <Field invalid={Boolean(error)} className="grid min-w-0 gap-1">
    <FieldLabel className="text-xs font-semibold">{label}</FieldLabel>
    <SdkInput {...props} className={['ui-input min-h-8 w-full px-3 py-1', className].filter(Boolean).join(' ')} />
    {error && <FieldNotice>{error}</FieldNotice>}
  </Field>;
}

export type TextareaProps = ComponentProps<typeof SdkTextarea> & {
  /** Embedded fields delegate the focus outline to their containing surface. */
  surface?: 'standalone' | 'embedded';
};

export function Textarea({ className, surface = 'standalone', ...props }: TextareaProps) {
  return <SdkTextarea {...props} className={[
    'ui-input block w-full resize-none px-3 py-2 leading-normal',
    surface === 'embedded' && 'ui-input-embedded ui-focus-delegate',
    className,
  ].filter(Boolean).join(' ')} />;
}

interface TextareaFieldProps extends TextareaProps {
  label: string;
  /** On a page the field is a group of its own, so its label matches the groups around it. */
  group?: boolean;
  error?: string;
}

/** Associates a visible label and validation message with the input. */
export function TextareaField({ label, group, error, ...props }: TextareaFieldProps) {
  return <Field invalid={Boolean(error)} className="grid min-w-0 gap-1">
    <FieldLabel className={group ? 'ui-group-label mb-1' : 'text-xs font-semibold'}>{label}</FieldLabel>
    <Textarea {...props} />
    {error && <FieldNotice>{error}</FieldNotice>}
  </Field>;
}

/** A compact search box named by `label`, without a visible one. `shortcut` is the key that focuses it, shown with a search icon. */
export function SearchField({ label, className, shortcut, page = false, ...props }: ComponentProps<typeof SdkInput> & {
  label: string;
  shortcut?: string;
  /** On a page it stands with the other 32 px fields and shows its icon. */
  page?: boolean;
}) {
  const framed = page || Boolean(shortcut);
  const input = <SdkInput {...props} type="search" aria-label={label} placeholder={label} aria-keyshortcuts={shortcut}
    className={['ui-input ui-search w-full min-w-0', page ? 'min-h-8 text-ui' : 'h-7 min-h-7 rounded-control text-xs', framed ? 'peer ps-[calc(--spacing(8)-1px)] pe-2' : 'px-2', !framed && className].filter(Boolean).join(' ')} />;
  if (!framed) return input;
  return <div className={['relative min-w-0', className].filter(Boolean).join(' ')}>
    {input}
    <SearchIcon size={16} aria-hidden="true" className="pointer-events-none absolute start-2 top-1/2 -translate-y-1/2 text-subtle" />
    {/* Typing needs the room, and the key does nothing once the box has focus. */}
    {shortcut && <Keycaps keys={shortcut} className="pointer-events-none absolute end-2 top-1/2 -translate-y-1/2 peer-focus:hidden peer-[:not(:placeholder-shown)]:hidden" />}
  </div>;
}
