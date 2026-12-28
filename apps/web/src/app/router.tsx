import { createHashHistory, createRootRoute, createRoute, createRouter, Link } from '@tanstack/react-router';
import type { ReactElement } from 'react';
import { agentSessionId, agentProvider, externalAgentProvider, projectId, nativeAgentProvider, offeredNativeAgents } from '@yokai/workbench-contract';
import type { ExternalAgentProvider, NativeAgentProvider } from '@yokai/workbench-contract';
import { extensionTabs, paths, workspace } from '../config/constants';
import type { ExtensionTab } from '../config/constants';
import { ExtensionViewPage } from '../features/extension-views';
import { HomePage, homeSessionSchema, useLastThread } from '../features/sessions';
import type { HomeSearch } from '../features/sessions';
import { SettingsPage, settingsPanel } from '../features/settings/settings-page';
import type { SettingsPanel } from '../features/settings/settings-page';
import { workbenchClient } from '../platform/client';
import { PageUnavailable } from './page-state';
import { WorkbenchRoot } from './workbench-root';

const rootRoute = createRootRoute({
  component: WorkbenchRoot,
  notFoundComponent: () => <main className="page-content h-dvh">
    <PageUnavailable heading="h1" title="Page unavailable" action={<Link to={paths.home} search={{}} className="action-link">Back to Home</Link>} />
  </main>,
});

const home = createRoute({
  getParentRoute: () => rootRoute, path: paths.home,
  validateSearch: (search: Record<string, unknown>): HomeSearch => {
    const session = homeSessionSchema.safeParse(search.session);
    const project = projectId.safeParse(search.project);
    const agent = agentProvider.safeParse(search.agent);
    if (session.success) return session.data === 'new'
      ? { session: 'new', project: project.data, agent: agent.data } : { session: session.data };
    return project.success ? { project: project.data } : {};
  },
  component: function Home(): ReactElement {
    const { session, project, agent } = home.useSearch();
    const reopened = useLastThread();
    const initial = workbenchClient.mode === 'desktop' && !project ? reopened ?? 'new' : workspace.initialSession;
    return <HomePage sessionId={session ?? initial} projectId={project} draftAgent={agent} />;
  },
});

const extensions = createRoute({
  getParentRoute: () => rootRoute, path: paths.extensions,
  validateSearch: (search: Record<string, unknown>): { view?: 'available' } => search.view === 'available' ? { view: 'available' } : {},
  component: function Extensions(): ReactElement {
    return <SettingsPage panel="tools" />;
  },
});

const extension = createRoute({
  getParentRoute: () => rootRoute, path: paths.extension,
  validateSearch: (search: Record<string, unknown>): { tab?: ExtensionTab; tool?: string } => {
    const tab = extensionTabs.find((value) => value === search.tab);
    return { ...(tab && { tab }), ...(typeof search.tool === 'string' && { tool: search.tool }) };
  },
  component: function Extension(): ReactElement {
    return <SettingsPage panel="tools" />;
  },
});

const settings = createRoute({
  getParentRoute: () => rootRoute,
  path: paths.settings,
  validateSearch: (search: Record<string, unknown>): { panel?: SettingsPanel; toolProject?: string; toolThread?: string; provider?: ExternalAgentProvider | NativeAgentProvider } => {
    const panel = settingsPanel.safeParse(search.panel);
    if (!panel.success) return {};
    if (panel.data === 'tools') return { panel: 'tools', toolProject: projectId.safeParse(search.toolProject).data,
      toolThread: agentSessionId.safeParse(search.toolThread).data };
    if (panel.data === 'local' && !offeredNativeAgents.length) return { panel: 'providers' };
    const providers = panel.data === 'external' ? externalAgentProvider : panel.data === 'local' ? nativeAgentProvider : undefined;
    const provider = providers?.safeParse(search.provider);
    return provider?.success ? { panel: panel.data, provider: provider.data } : { panel: panel.data };
  },
  component: function Settings(): ReactElement {
    const { panel = 'general', provider } = settings.useSearch();
    return <SettingsPage panel={panel} provider={provider} />;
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
  routeTree: rootRoute.addChildren([home, extensions, extension, settings, view]),
  history: createHashHistory(),
});

declare module '@tanstack/react-router' {
  interface Register { router: typeof router }
}
