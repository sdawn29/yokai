import { CodeIcon, EyeIcon, SegmentedControl, SegmentedControlItem, Tooltip } from '@yokai/ui';

/** Between something and the source it is made from. */
export function ViewToggle({ preview, onChange, label = 'File view' }: { preview: boolean; onChange(preview: boolean): void; label?: string }) {
  return <SegmentedControl aria-label={label} value={preview ? 'preview' : 'code'} onValueChange={(next) => onChange(next === 'preview')}
    className="flex shrink-0 gap-0.5 rounded-control bg-inset p-0.5">
    {([['code', 'Code', CodeIcon], ['preview', 'Preview', EyeIcon]] as const).map(([value, name, Icon]) =>
      <Tooltip key={value} text={name} side="bottom">
        <SegmentedControlItem value={value} aria-label={name}
          className="ui-control grid h-6 w-control place-items-center rounded-md border-0 bg-transparent p-0 text-muted hover:text-ink aria-checked:bg-selected aria-checked:text-ink">
          <Icon size={16} />
        </SegmentedControlItem>
      </Tooltip>)}
  </SegmentedControl>;
}
