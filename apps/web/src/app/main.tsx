import { createRoot } from 'react-dom/client';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { RouterProvider } from '@tanstack/react-router';
import { trackInputTabFocus } from '@yokai/ui';
import { router } from './router';
import './style.css';

const queryClient = new QueryClient({
  defaultOptions: {
    queries: { networkMode: 'always', retry: false, refetchOnWindowFocus: false },
    mutations: { networkMode: 'always', retry: false },
  },
});

const root = document.getElementById('root');
if (!root) throw new Error('Missing workbench root');
const stopTrackingInputFocus = trackInputTabFocus(document);
import.meta.hot?.dispose(stopTrackingInputFocus);
createRoot(root).render(
  <QueryClientProvider client={queryClient}><RouterProvider router={router} /></QueryClientProvider>,
);
