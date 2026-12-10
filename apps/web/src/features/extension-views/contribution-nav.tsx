import { Link } from '@tanstack/react-router';
import { paths } from '../../config/constants';
import { useWorkbench } from '../workbench';

export function ContributionNav() {
  const { data } = useWorkbench();
  const views = data?.views ?? [];
  if (views.length === 0) return null;
  return <nav aria-label="Extension views" className="mt-2 grid gap-0.5">
    <h2 className="section-heading font-normal">Extension views</h2>
    {(['sidebar', 'main'] as const).map((location) => {
      const items = views.filter((view) => view.location === location);
      if (items.length === 0) return null;
      return <div className="grid gap-0.5" key={location}>
        {location === 'main' && <h3 className="px-1 text-xs text-muted">Main views</h3>}
        {items.map(({ id, title }) => <Link key={id} to={paths.view} params={{ viewId: id }}
          className="section-link font-medium" activeProps={{ 'aria-current': 'page' }}>
          <span className="min-w-0 wrap-anywhere">{title}</span>
        </Link>)}
      </div>;
    })}
  </nav>;
}
