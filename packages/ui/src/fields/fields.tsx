import { Field, FieldError, FieldLabel } from '@ui-sdk/react/field';
import { Input as SdkInput } from '@ui-sdk/react/input';
import { Textarea as SdkTextarea } from '@ui-sdk/react/textarea';
import type { ComponentProps } from 'react';

export function TextField({ label, error, className, ...props }: ComponentProps<typeof SdkInput> & { label: string; error?: string }) {
  return <Field invalid={Boolean(error)} className="grid min-w-0 gap-1.5">
    <FieldLabel className="text-xs font-semibold">{label}</FieldLabel>
    <SdkInput {...props} className={['ui-input min-h-8 w-full px-2.5 py-1.5', className].filter(Boolean).join(' ')} />
    {error && <FieldError role="alert" className="text-xs leading-relaxed text-danger">{error}</FieldError>}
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
  error?: string;
}

/** Associates a visible label and validation message with the input. */
export function TextareaField({ label, error, ...props }: TextareaFieldProps) {
  return <Field invalid={Boolean(error)} className="grid min-w-0 gap-1.5">
    <FieldLabel className="text-xs font-semibold">{label}</FieldLabel>
    <Textarea {...props} />
    {error && <FieldError role="alert" className="text-xs leading-relaxed text-danger">{error}</FieldError>}
  </Field>;
}

/** A compact search box named by `label`, without a visible one. */
export function SearchField({ label, className, ...props }: ComponentProps<typeof SdkInput> & { label: string }) {
  return <SdkInput {...props} type="search" aria-label={label} placeholder={label}
    className={['ui-input h-7 min-h-7 w-full min-w-0 rounded-control px-2 text-xs', className].filter(Boolean).join(' ')} />;
}
