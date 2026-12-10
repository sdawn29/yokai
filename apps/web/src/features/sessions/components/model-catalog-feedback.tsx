import { Button } from '@yokai/ui';
import type { useModelChoices } from '../data/model-choices';

export function ModelCatalogFeedback({ catalogs }: { catalogs: ReturnType<typeof useModelChoices>['catalogs'] }) {
  return Object.entries(catalogs).filter(([, models]) => models.isEnabled && models.isError && !models.data && !models.isFetching)
    .map(([name, models]) => <div key={name} className="flex flex-wrap items-center justify-between gap-x-2 px-2 pb-1 text-xs text-muted">
      <span role="status">{models.error?.message}</span>
      <Button className="text-xs" onClick={() => { void models.refetch(); }}>Retry {name} models</Button>
    </div>);
}
