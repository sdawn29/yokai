import { Button, PageGroup, SwitchRow } from '@yokai/ui';
import { useLayout } from '../../../app/layout-state';

export function LayoutSettings() {
  const { leftOpen, homeRightOpen, sidebarWidths, setLeftOpen, setHomeRightOpen, resetSidebarWidths } = useLayout();

  return <PageGroup label="Sidebars" id="sidebar-settings">
    <div className="ui-list [&_[data-slot=field]]:px-4 [&_[data-slot=field]]:py-3">
      <SwitchRow label="Show left sidebar" description="Show the current section’s navigation beside the activity rail."
        checked={leftOpen} onChange={setLeftOpen} />
      <SwitchRow label="Show Files on Home" description="Open the file browser beside new threads."
        checked={homeRightOpen} onChange={setHomeRightOpen} />
      <div className="ui-row flex-wrap justify-between gap-x-4 px-4 py-3">
        <div>
          <p className="text-ui font-medium">Sidebar widths</p>
          <p className="mt-0.5 text-xs text-muted">Restore the default widths for both sidebars.</p>
        </div>
        <Button variant="secondary" disabled={Object.keys(sidebarWidths).length === 0}
          onClick={resetSidebarWidths}>Reset sidebar widths</Button>
      </div>
    </div>
  </PageGroup>;
}
