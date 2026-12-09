import { createHashHistory, createRootRoute, createRoute, createRouter, Link } from '@tanstack/react-router';
import type { ReactElement } from 'react';
import { projectId } from '@yokai/workbench-contract';
import { paths, workspace } from '../config/constants';
import { ExtensionViewPage } from '../features/extension-views';
import { ExtensionsPage } from '../features/extensions';
import { HomePage, homeSessionSchema } from '../features/sessions';
import type { HomeSessionId } from '../features/sessions';
import { SettingsPage } from '../features/settings/settings-page';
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
  validateSearch: (search: Record<string, unknown>): { session?: HomeSessionId; project?: string } => {
    const session = homeSessionSchema.safeParse(search.session);
    if (session.success) return { session: session.data };
    const project = projectId.safeParse(search.project);
    return project.success ? { project: project.data } : {};
  },
  component: function Home(): ReactElement {
    const { session, project } = home.useSearch();
    return <HomePage sessionId={session ?? workspace.initialSession} projectId={project} />;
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

const settings = createRoute({
  getParentRoute: () => rootRoute, path: paths.settings, component: SettingsPage,
});

const view = createRoute({
  getParentRoute: () => rootRoute, path: paths.view,
  component: function View(): ReactElement {
    const id = view.useParams().viewId;
    return <ExtensionViewPage key={id} viewId={id} />;
  },
});

export const router = createRouter({
  routeTree: rootRoute.addChildren([home, extensions, extension, tools, tool, settings, view]),
  history: createHashHistory(),
});

declare module '@tanstack/react-router' {
  interface Register { router: typeof router }
}
