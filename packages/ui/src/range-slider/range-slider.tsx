import { Slider, SliderControl, SliderIndicator, SliderThumb, SliderTrack } from '@ui-sdk/react/slider';

/** A number along a continuous scale, with its value beside it. For a few named levels use `PickerSlider`. */
export function RangeSlider({ label, value, min = 0, max = 100, onChange }: {
  label: string;
  value: number;
  min?: number;
  max?: number;
  onChange(value: number): void;
}) {
  return <span className="flex items-center gap-2">
    <Slider min={min} max={max} value={value} onValueChange={(next) => onChange(Number(next))} className="m-0 w-44 min-w-0">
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
