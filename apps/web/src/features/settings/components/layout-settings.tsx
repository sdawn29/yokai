import { Button, SwitchRow } from '@yokai/ui';
import { useLayout } from '../../../app/layout-state';

export function LayoutSettings() {
  const { leftOpen, homeRightOpen, sidebarWidths, setLeftOpen, setHomeRightOpen, resetSidebarWidths } = useLayout();

  return <section className="ui-surface" aria-labelledby="sidebar-settings">
    <header className="rule-b px-4 py-3">
      <h3 id="sidebar-settings" className="ui-section-title">Sidebars</h3>
    </header>
    <div className="ui-dividers [&_[data-slot=field]]:px-4 [&_[data-slot=field]]:py-3">
      <SwitchRow label="Show left sidebar" description="Show the current section’s navigation beside the activity rail."
        checked={leftOpen} onChange={setLeftOpen} />
      <SwitchRow label="Show Browser and Files on Home" description="Keep both tools available in the right pane."
        checked={homeRightOpen} onChange={setHomeRightOpen} />
      <div className="ui-row flex-wrap justify-between gap-x-4 px-4 py-3">
        <div>
          <p className="text-[13px] font-medium">Sidebar widths</p>
          <p className="mt-0.5 text-xs text-muted">Restore the default widths for both sidebars.</p>
        </div>
        <Button variant="secondary" disabled={Object.keys(sidebarWidths).length === 0}
          onClick={resetSidebarWidths}>Reset sidebar widths</Button>
      </div>
    </div>
  </section>;
}
