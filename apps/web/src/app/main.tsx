import { createRoot } from 'react-dom/client';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { RouterProvider } from '@tanstack/react-router';
import { trackInputTabFocus } from '@yokai/ui';
import { router } from './router';
import { preferencesOptions } from './preferences';
import { overlayScrollbars } from './overlay-scrollbars';
import { markPhone } from '../platform/client';
import './style.css';

const queryClient = new QueryClient({
  defaultOptions: {
    queries: { networkMode: 'always', retry: false, refetchOnWindowFocus: false },
    mutations: { networkMode: 'always', retry: false },
  },
});

markPhone();
const root = document.getElementById('root');
if (!root) throw new Error('Missing workbench root');
const stopTrackingInputFocus = trackInputTabFocus(document);
import.meta.hot?.dispose(stopTrackingInputFocus);
const stopOverlayScrollbars = overlayScrollbars(document);
import.meta.hot?.dispose(stopOverlayScrollbars);
// What opens first and how it looks come from the preferences, so they are read before anything is drawn.
void queryClient.prefetchQuery(preferencesOptions).then(() => createRoot(root).render(
  <QueryClientProvider client={queryClient}><RouterProvider router={router} /></QueryClientProvider>,
));
