import { createHashHistory, createRootRoute, createRoute, createRouter, Link } from '@tanstack/react-router';
import type { ReactElement } from 'react';
import { paths } from '../config/constants';
import { ExtensionViewPage } from '../features/extension-views';
import { ExtensionsPage } from '../features/extensions';
import { HomePage, sampleSessionSchema, useSessionPreview } from '../features/sessions';
import type { SampleSessionId } from '../features/sessions';
import { ToolsPage } from '../features/tools';
import { WorkbenchRoot } from './workbench-root';

const rootRoute = createRootRoute({
  component: WorkbenchRoot,
  notFoundComponent: () => <main className="page-content">
    <h1 className="text-lg font-semibold">Page unavailable</h1>
    <Link to={paths.home} search={{}} className="mt-3 inline-block text-sm underline">Back to Home</Link>
  </main>,
});

const home = createRoute({
  getParentRoute: () => rootRoute, path: paths.home,
  validateSearch: (search: Record<string, unknown>): { session?: SampleSessionId } => {
    const session = sampleSessionSchema.safeParse(search.session);
    return session.success ? { session: session.data } : {};
  },
  component: function Home(): ReactElement {
    const { session } = home.useSearch();
    const last = useSessionPreview((state) => state.lastSession);
    return <HomePage sessionId={session ?? last} />;
  },
});

const extensions = createRoute({
  getParentRoute: () => rootRoute, path: paths.extensions, component: () => <ExtensionsPage />,
});

const extension = createRoute({
  getParentRoute: () => rootRoute, path: paths.extension,
  component: function Extension(): ReactElement {
    return <ExtensionsPage extensionId={extension.useParams().extensionId} />;
  },
});

const tools = createRoute({
  getParentRoute: () => rootRoute, path: paths.tools, component: () => <ToolsPage />,
});

const tool = createRoute({
  getParentRoute: () => rootRoute, path: paths.tool,
  component: function Tool(): ReactElement {
    return <ToolsPage toolId={tool.useParams().toolId} />;
  },
});

const view = createRoute({
  getParentRoute: () => rootRoute, path: paths.view,
  component: function View(): ReactElement {
    const id = view.useParams().viewId;
    return <ExtensionViewPage key={id} viewId={id} />;
  },
});

export const router = createRouter({
  routeTree: rootRoute.addChildren([home, extensions, extension, tools, tool, view]),
  history: createHashHistory(),
});

declare module '@tanstack/react-router' {
  interface Register { router: typeof router }
}
