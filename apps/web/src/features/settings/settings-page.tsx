import { Link } from '@tanstack/react-router';
import { Button } from '@yokai/ui';
import { useLayout } from '../../app/layout-state';
import { WorkspaceFrame } from '../../app/workspace-frame';
import { paths } from '../../config/constants';

export function SettingsPage() {
  const { leftOpen, homeRightOpen, sidebarWidths, setLeftOpen, setHomeRightOpen, resetSidebarWidths } = useLayout();

  return <WorkspaceFrame section="Settings" title="Settings" sidebar={
    <nav aria-label="Settings pages">
      <Link to={paths.settings} className="section-link" aria-current="page">Layout</Link>
    </nav>
  }>
    <section className="page-content" aria-labelledby="layout-settings">
      <h2 id="layout-settings" className="text-2xl font-semibold tracking-tight">Layout</h2>
      <p className="mt-1 text-sm text-muted">Changes apply for the current launch.</p>
      <div className="ui-surface mt-5 grid gap-4 p-4">
        <label className="flex cursor-pointer items-center justify-between gap-4 text-sm">
          Show left sidebar
          <input type="checkbox" checked={leftOpen} onChange={(event) => setLeftOpen(event.currentTarget.checked)}
            className="size-4 shrink-0 accent-action" />
        </label>
        <label className="flex cursor-pointer items-center justify-between gap-4 text-sm">
          Show Browser and Files on Home
          <input type="checkbox" checked={homeRightOpen} onChange={(event) => setHomeRightOpen(event.currentTarget.checked)}
            className="size-4 shrink-0 accent-action" />
        </label>
        <div className="rule-t pt-3">
          <Button variant="secondary" disabled={Object.keys(sidebarWidths).length === 0}
            onClick={resetSidebarWidths}>Reset sidebar widths</Button>
        </div>
      </div>
    </section>
  </WorkspaceFrame>;
}
