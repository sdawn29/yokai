import type { ComponentProps } from 'react';
import { Button as SdkButton } from '@ui-sdk/react/button';

/** A UI SDK button that brings no look of its own, for rows, chips and links in text that draw themselves. */
export function PlainButton(props: ComponentProps<typeof SdkButton>) {
  // Its own slot name keeps the library's default button style off it. Only the rendered element can change the slot.
  return <SdkButton type="button" render={<button data-slot="plain-button" />} {...props} />;
}
