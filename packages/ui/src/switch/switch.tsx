import { Field, FieldDescription, FieldLabel } from '@ui-sdk/react/field';
import { Switch as SdkSwitch, SwitchThumb } from '@ui-sdk/react/switch';
import type { ComponentProps } from 'react';

export function Switch(props: Pick<ComponentProps<typeof SdkSwitch>, 'aria-label' | 'checked' | 'readOnly' | 'onCheckedChange'>) {
  return <SdkSwitch {...props} type="button" className="ui-switch">
    <SwitchThumb className="ui-switch-thumb" />
  </SdkSwitch>;
}

export function SwitchRow({ label, description, checked, onChange }: {
  label: string;
  description?: string;
  checked: boolean;
  onChange(checked: boolean): void;
}) {
  return <Field className="ui-row flex-row justify-between gap-4 py-2">
    <div className="min-w-0">
      <FieldLabel className="block cursor-pointer text-[13px] font-medium">{label}</FieldLabel>
      {description && <FieldDescription className="mt-0.5 block text-xs text-muted">{description}</FieldDescription>}
    </div>
    <Switch checked={checked} onCheckedChange={onChange} />
  </Field>;
}
