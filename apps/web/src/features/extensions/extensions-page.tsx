import { Link } from '@tanstack/react-router';
import { Notice } from '@yokai/ui';
import { PageLoading, PageUnavailable } from '../../app/page-state';
import { WorkspaceFrame } from '../../app/workspace-frame';
import { paths } from '../../config/constants';
import type { ExtensionTab } from '../../config/constants';
import { HomeSidebar } from '../sessions';
import { useWorkbench } from '../workbench';
import { ExtensionDetail } from './components/extension-detail';
import { ExtensionList } from './components/extension-list';
import { useExtensionActions, useExtensionLibrary } from './data/extension-mutations';

export function ExtensionsPage({ extensionId, view = 'installed', tab, toolId }: {
  extensionId?: string; view?: 'installed' | 'available'; tab?: ExtensionTab; toolId?: string;
}) {
  const { data, isPending, error } = useWorkbench();
  const library = useExtensionLibrary();
  const actions = useExtensionActions();
  const extension = data?.extensions.find(({ id }) => id === extensionId);
  const refresh = () => { void library.refetch(); };
  const failure = error ?? library.error ?? actions.error;
  const title = extensionId ? extension?.name ?? 'Unavailable' : view === 'available' ? 'Available' : 'Installed';

  return <WorkspaceFrame section="Extensions" title={title} parent="Extensions" heading={false} sidebar={<HomeSidebar />}>
    <div className="page-content">
      {isPending && <PageLoading>Loading extensions</PageLoading>}
      {failure && <Notice>{failure.message}</Notice>}
      {data && (extensionId ? (extension
        ? <ExtensionDetail extension={extension} data={data} tab={tab} toolId={toolId} actions={actions} refresh={refresh}
          missingToken={library.data?.missingTokens.includes(extension.id) ?? false} />
        : <PageUnavailable title="Extension unavailable" description="It is not installed."
          action={<Link to={paths.extensions} className="action-link">Back to installed extensions</Link>} />)
        : <ExtensionList view={view} extensions={data.extensions} library={library.data} actions={actions} refresh={refresh} />)}
    </div>
  </WorkspaceFrame>;
}
