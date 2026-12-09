import { Button, PageHeading, SettingsIcon, SwitchRow } from '@yokai/ui';
import { useLayout } from '../../../app/layout-state';

export function LayoutSettings() {
  const { leftOpen, homeRightOpen, sidebarWidths, setLeftOpen, setHomeRightOpen, resetSidebarWidths } = useLayout();

  return <section className="page-content" aria-labelledby="layout-settings">
    <PageHeading title="Layout" id="layout-settings" icon={<SettingsIcon size={17} />}
      description="Changes apply immediately and are saved for the next launch." />
    <div className="ui-list mt-4">
      <SwitchRow label="Show left sidebar" description="Show the navigation for the current section beside the activity rail."
        checked={leftOpen} onChange={setLeftOpen} />
      <SwitchRow label="Show Browser and Files on Home" checked={homeRightOpen} onChange={setHomeRightOpen} />
      <div className="ui-row flex-wrap justify-between gap-x-4 py-2">
        <p className="text-[13px] font-medium">Sidebar widths</p>
        <Button variant="secondary" disabled={Object.keys(sidebarWidths).length === 0}
          onClick={resetSidebarWidths}>Reset sidebar widths</Button>
      </div>
    </div>
  </section>;
}
