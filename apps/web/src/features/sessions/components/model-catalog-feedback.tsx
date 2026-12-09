import { Button } from '@yokai/ui';
import type { useModelChoices } from '../data/model-choices';

export function ModelCatalogFeedback({ catalogs }: { catalogs: ReturnType<typeof useModelChoices>['catalogs'] }) {
  return Object.entries(catalogs).map(([name, models]) => models.isFetching && !models.data
    ? <p key={name} role="status" className="px-2 pb-1.5 text-xs text-muted">Loading {name} models…</p>
    : models.isError && <div key={name} className="flex flex-wrap items-center justify-between gap-x-2 px-2 pb-1 text-xs text-muted">
      <span role="status">{models.error.message}</span>
      <Button className="text-xs" onClick={() => { void models.refetch(); }}>Retry {name} models</Button>
    </div>);
}
