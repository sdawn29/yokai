import { Link } from '@tanstack/react-router';
import { paths } from '../../config/constants';
import { useWorkbench } from '../workbench';

export function ContributionNav() {
  const { data } = useWorkbench();
  const views = data?.views ?? [];
  if (views.length === 0) return null;
  return <nav aria-label="Extension views" className="mt-4 grid gap-1">
    <h2 className="section-heading">Extension views</h2>
    {(['sidebar', 'main'] as const).map((location) => {
      const items = views.filter((view) => view.location === location);
      if (items.length === 0) return null;
      return <div className="grid gap-1" key={location}>
        {location === 'main' && <h3 className="px-1 text-xs text-muted">Main views</h3>}
        {items.map(({ id, title }) => <Link key={id} to={paths.view} params={{ viewId: id }}
          className="section-link" activeProps={{ 'aria-current': 'page' }} title={title}>
          <span className="truncate">{title}</span>
        </Link>)}
      </div>;
    })}
  </nav>;
}
