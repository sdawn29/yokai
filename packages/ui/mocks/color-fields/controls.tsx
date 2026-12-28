import { ColorPicker, ColorPickerArea, ColorPickerAreaThumb, ColorPickerSlider, ColorPickerSliderThumb } from '@ui-sdk/react/color-picker';
import type { ColorChannel } from '@ui-sdk/core/color';
import { Slider, SliderControl, SliderIndicator, SliderThumb, SliderTrack } from '@ui-sdk/react/slider';
import { useState } from 'react';
import { Input, PlainButton, Popover, PopoverContent, PopoverTrigger } from '../../src';

const hex = /^#[0-9a-f]{6}$/i;
const thumb = 'size-4 rounded-sm border-2 focus-visible:bg-(--color-picker-color)! focus-visible:outline-2! focus-visible:outline-offset-1! focus-visible:outline-ink! focus-visible:outline-solid!';

function Channel({ channel, label }: { channel: ColorChannel; label?: string }) {
  const slider = <ColorPickerSlider channel={channel} className={`h-3 rounded-sm shadow-none ${channel === 'hue' ? 'bg-(image:--color-slider-spectrum)!' : ''}`}>
    <ColorPickerSliderThumb className={thumb} />
  </ColorPickerSlider>;
  if (!label) return slider;
  return <div className="grid gap-2 text-xs text-muted"><span aria-hidden="true">{label}</span>{slider}</div>;
}

/** A color as a swatch that opens the picker, and as text. A: an area and a hue slider. B: one labelled slider per value. */
export function ColorField({ design, label, value, onChange }: { design: 'a' | 'b'; label: string; value: string; onChange(value: string): void }) {
  const [draft, setDraft] = useState<string>();
  const bad = draft !== undefined && !hex.test(draft);
  return <span className="flex items-center gap-2">
    <ColorPicker aria-label={label} value={value} onValueChange={(next) => onChange(next.toLowerCase())} className="contents">
      <Popover presentation="auto">
        <PopoverTrigger render={<PlainButton aria-label={label} />} style={{ background: value }}
          className="ui-edge size-control shrink-0 cursor-pointer rounded-control border-0 p-0" />
        <PopoverContent align="end" sideOffset={8} collisionPadding={12} aria-label={label}
          className="ui-overlay-surface ui-popup-motion ui-edge z-[60] grid w-60 gap-3 rounded-field border-0 p-3 shadow-overlay">
          {design === 'a' ? <>
            <ColorPickerArea className="h-36 rounded-control shadow-none"><ColorPickerAreaThumb className={thumb} /></ColorPickerArea>
            <Channel channel="hue" />
          </> : <>
            <Channel channel="hue" label="Hue" /><Channel channel="saturation" label="Saturation" /><Channel channel="brightness" label="Brightness" />
          </>}
        </PopoverContent>
      </Popover>
    </ColorPicker>
    <Input aria-label={`${label} as hex`} spellCheck={false} maxLength={7} className="ui-input h-8 w-24 px-3 font-mono text-xs"
      value={draft ?? value} data-invalid={bad || undefined} aria-invalid={bad}
      onValueChange={(text) => { setDraft(text); if (hex.test(text)) onChange(text.toLowerCase()); }} onBlur={() => setDraft(undefined)} />
  </span>;
}

export function RangeSlider({ label, value, onChange }: { label: string; value: number; onChange(value: number): void }) {
  return <span className="flex items-center gap-2">
    <Slider min={0} max={100} value={value} onValueChange={(next) => onChange(Number(next))} className="m-0 w-44 min-w-0">
      <SliderControl className="h-control cursor-pointer rounded-control has-focus-visible:ui-focus-ring">
        <SliderTrack className="h-2 rounded-sm bg-edge">
          <SliderIndicator className="rounded-sm bg-subtle" />
          <SliderThumb aria-label={label} className="h-4 w-1 rounded-sm border-0 bg-ink outline-none!" />
        </SliderTrack>
      </SliderControl>
    </Slider>
    <span aria-hidden="true" className="w-8 text-end text-xs tabular-nums text-muted">{value}</span>
  </span>;
}
