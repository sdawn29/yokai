import { Field, FieldError, FieldLabel } from '@ui-sdk/react/field';
import { Textarea as SdkTextarea } from '@ui-sdk/react/textarea';
import type { ComponentProps } from 'react';

export type TextareaProps = ComponentProps<typeof SdkTextarea> & {
  /** Embedded fields use the border and focus treatment of their containing surface. */
  surface?: 'standalone' | 'embedded';
};

export function Textarea({ className, surface = 'standalone', ...props }: TextareaProps) {
  return <SdkTextarea {...props} className={[
    'ui-input block w-full resize-none px-3 py-2.5 leading-relaxed',
    surface === 'embedded' && 'ui-input-embedded',
    className,
  ].filter(Boolean).join(' ')} />;
}

interface TextareaFieldProps extends TextareaProps {
  label: string;
  error?: string;
}

/** Associates a visible label and validation message with the input. */
export function TextareaField({ label, error, ...props }: TextareaFieldProps) {
  return <Field invalid={Boolean(error)} className="grid min-w-0 gap-2">
    <FieldLabel className="text-sm font-semibold">{label}</FieldLabel>
    <Textarea {...props} />
    {error && <FieldError role="alert" className="border-l border-focus pl-2.5 text-xs leading-relaxed">{error}</FieldError>}
  </Field>;
}
