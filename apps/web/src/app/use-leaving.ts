import { useEffect, useState } from 'react';

/** Whether something just closed is still on its way out, so that it can be drawn until its exit ends. Another `key` is another thing, which never lingers. */
export function useLeaving(open: boolean, key: string | undefined, duration: number) {
  const [kept, setKept] = useState<{ key: string | undefined }>();
  if (open && (!kept || kept.key !== key)) setKept({ key });
  useEffect(() => {
    if (open || !kept) return;
    const timer = window.setTimeout(() => setKept(undefined), duration);
    return () => window.clearTimeout(timer);
  }, [open, kept, duration]);
  return !open && kept !== undefined && kept.key === key;
}
