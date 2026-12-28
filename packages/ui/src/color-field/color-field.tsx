import { ColorPicker, ColorPickerArea, ColorPickerAreaThumb, ColorPickerSlider, ColorPickerSliderThumb } from '@ui-sdk/react/color-picker';
import { Input } from '@ui-sdk/react/input';
import { Popover, PopoverContent, PopoverTrigger } from '@ui-sdk/react/popover';
import { useState } from 'react';
import { PlainButton } from '../button/plain-button';

const hex = /^#[0-9a-f]{6}$/i;
// A handle shows the color it holds, so focus is a line around it and not the usual fill.
const handle = 'size-4 rounded-sm border-2 focus-visible:bg-(--color-picker-color)! focus-visible:outline-2! focus-visible:outline-offset-1! focus-visible:outline-ink! focus-visible:outline-solid!';

/** A color as a swatch that opens a picker, and as text. Takes and gives `#rrggbb` in lower case. */
export function ColorField({ label, value, onChange }: { label: string; value: string; onChange(value: string): void }) {
  const [draft, setDraft] = useState<string>();
  const bad = draft !== undefined && !hex.test(draft);
  return <span className="flex items-center gap-2">
    <ColorPicker aria-label={label} value={value} onValueChange={(next) => onChange(next.toLowerCase())} className="contents">
      <Popover presentation="auto">
        <PopoverTrigger render={<PlainButton aria-label={label} />} style={{ background: value }}
          className="ui-edge size-control shrink-0 cursor-pointer rounded-control border-0 p-0" />
        <PopoverContent align="end" sideOffset={8} collisionPadding={12} aria-label={label}
          className="ui-overlay-surface ui-popup-motion ui-edge z-[60] grid w-60 gap-3 rounded-field border-0 p-3 shadow-overlay">
          <ColorPickerArea className="h-36 rounded-control shadow-none"><ColorPickerAreaThumb className={handle} /></ColorPickerArea>
          <ColorPickerSlider channel="hue" className="h-3 rounded-sm bg-(image:--color-slider-spectrum)! shadow-none">
            <ColorPickerSliderThumb className={handle} />
          </ColorPickerSlider>
        </PopoverContent>
      </Popover>
    </ColorPicker>
    <Input aria-label={`${label} as hex`} spellCheck={false} maxLength={7} className="ui-input h-8 w-24 px-3 font-mono text-xs"
      value={draft ?? value} data-invalid={bad || undefined} aria-invalid={bad}
      onValueChange={(text) => { setDraft(text); if (hex.test(text)) onChange(text.toLowerCase()); }} onBlur={() => setDraft(undefined)} />
  </span>;
}
