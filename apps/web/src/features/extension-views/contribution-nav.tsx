import { Link } from '@tanstack/react-router';
import { SidebarGroupHeading } from '../../app/sidebar';
import { paths } from '../../config/constants';
import { useWorkbench } from '../workbench';

export function ContributionNav() {
  const { data } = useWorkbench();
  // Pane views are opened from the side pane, not from here.
  const views = data?.views.filter((view) => view.location !== 'pane') ?? [];
  if (views.length === 0) return null;
  return <nav aria-label="Extension views" className="grid gap-0.5">
    <SidebarGroupHeading>Extension views</SidebarGroupHeading>
    {(['sidebar', 'main'] as const).map((location) => {
      const items = views.filter((view) => view.location === location);
      if (items.length === 0) return null;
      return <div className="grid gap-0.5" key={location}>
        {location === 'main' && <h3 className="px-2 text-xs text-subtle">Main views</h3>}
        {items.map(({ id, title }) => <Link key={id} to={paths.view} params={{ viewId: id }}
          className="section-link section-item" activeProps={{ 'aria-current': 'page' }}>
          <span className="min-w-0 wrap-anywhere">{title}</span>
        </Link>)}
      </div>;
    })}
  </nav>;
}
