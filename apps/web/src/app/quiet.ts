import { useEffect } from 'react';
import { remote } from '../platform/client';
import { useLayout } from './layout-state';
import { usePreferences, useSetPreferences } from './preferences';

/**
 * Do not disturb. On the Mac it also holds the system's notifications, so the service has to know and it is a preference.
 * A paired phone or browser keeps its own, and so never silences the Mac.
 */
export function useQuiet() {
  const { doNotDisturb } = usePreferences();
  const { mutate } = useSetPreferences();
  const here = useLayout((state) => state.doNotDisturb);
  const setOptions = useLayout((state) => state.setSidebarOptions);
  // The Mac's window kept it with the layout too, before notifications followed it.
  const earlier = !remote && here;
  useEffect(() => {
    if (!earlier) return;
    setOptions({ doNotDisturb: false });
    mutate({ doNotDisturb: true });
  }, [earlier, mutate, setOptions]);
  const set = (value: boolean) => { if (remote) setOptions({ doNotDisturb: value }); else mutate({ doNotDisturb: value }); };
  return [remote ? here : doNotDisturb || here, set] as const;
}
