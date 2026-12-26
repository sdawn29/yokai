import { SegmentedControl, SegmentedControlItem, Tooltip } from '@yokai/ui';
import { useLayout } from '../../../../app/layout-state';

/** Each layout drawn as it looks: removed lines in danger, added lines in positive. */
function LayoutIcon({ split }: { split: boolean }) {
  return <svg width="16" height="16" viewBox="0 0 14 14" aria-hidden="true">{split
    ? <><rect x="1" y="1" width="5.5" height="12" rx="1.5" className="fill-danger" /><rect x="7.5" y="1" width="5.5" height="12" rx="1.5" className="fill-positive" /></>
    : <><rect x="1" y="1" width="12" height="5.5" rx="1.5" className="fill-danger" /><rect x="1" y="7.5" width="12" height="5.5" rx="1.5" className="fill-positive" /></>}</svg>;
}

/** Unified or side by side, each drawn as it looks. */
export function LayoutSwitch() {
  const diffView = useLayout((state) => state.diffView);
  const setDiffView = useLayout((state) => state.setDiffView);
  return <SegmentedControl aria-label="Diff layout" value={diffView} onValueChange={(value) => { if (value === 'unified' || value === 'split') setDiffView(value); }}
    className="inline-flex h-control min-h-0 shrink-0 items-center gap-0.5 rounded-control border-0 bg-raised p-0.5">
    {([['unified', 'Unified'], ['split', 'Side by side']] as const).map(([value, label]) => <Tooltip key={value} text={label} side="bottom">
      <SegmentedControlItem value={value} aria-label={label}
        className="grid h-6 min-h-0 w-7 place-items-center rounded-sm border-0 p-0 opacity-60 hover:opacity-100 aria-checked:bg-edge aria-checked:opacity-100"><LayoutIcon split={value === 'split'} /></SegmentedControlItem>
    </Tooltip>)}
  </SegmentedControl>;
}
