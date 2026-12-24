import { Link } from '@tanstack/react-router';
import { SettingsIcon, Tooltip } from '@yokai/ui';
import { paths } from '../config/constants';
import { useWaitingUpdates } from '../features/settings/components/provider-updates';
import { useHint } from '../features/shortcuts';

/** Opens Settings, with a dot while provider updates wait. */
export function SettingsLink({ current }: { current?: boolean }) {
  const hint = useHint('app.settings');
  const updates = useWaitingUpdates().length;
  const label = updates === 0 ? 'Settings' : `Settings, ${updates} provider ${updates === 1 ? 'update' : 'updates'}`;
  return <Tooltip text={label} shortcut={hint.text} side="top"><Link to={paths.settings} className="section-nav-link relative" aria-label={label} aria-keyshortcuts={hint.aria}
    aria-current={current ? 'page' : undefined}>
    <SettingsIcon size={16} />
    {updates > 0 && <span aria-hidden="true" className="absolute end-1 top-1 size-1.5 rounded-full ui-round bg-info" />}
  </Link></Tooltip>;
}
