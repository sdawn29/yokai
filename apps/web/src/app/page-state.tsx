import type { ComponentProps } from 'react';
import { EmptyState, Loading } from '@yokai/ui';
import { WorkingYokaiMark, YokaiMark } from './yokai-mark';

/** A whole page that is not here yet. The face speaks for the app, so areas inside a page never use these two. */
export function PageLoading({ children }: { children: string }) {
  return <Loading mark={<WorkingYokaiMark />}>{children}</Loading>;
}

/** A whole page that cannot be shown, and the way out of it. */
export function PageUnavailable(props: Omit<ComponentProps<typeof EmptyState>, 'icon' | 'mark'>) {
  return <EmptyState {...props} mark={<YokaiMark size={40} />} />;
}
