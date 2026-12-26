/** How a change to a thread's side pane is applied to what is kept of it. */
import { openPaneTabs, retainTabFiles, viewedChangesLimit } from '@yokai/workbench-contract';
import type { Actions, AgentSession, ChangesState } from '@yokai/workbench-contract';

type Patch = Omit<Actions['setWorkspaceFilesState']['args'], 'sessionId'>;

function mergeChanges(saved: ChangesState | undefined, { viewed, ...view }: NonNullable<Patch['changes']>): ChangesState {
  const next: ChangesState = { ...saved, ...Object.fromEntries(Object.entries(view).filter(([, value]) => value !== undefined)) };
  if (viewed) {
    const marks = new Map(saved?.viewed?.map(({ path, mark }) => [path, mark]));
    for (const { path, mark } of viewed) {
      // The newest mark goes last, so the limit drops the oldest.
      marks.delete(path);
      if (mark !== null) marks.set(path, mark);
    }
    next.viewed = [...marks].map(([path, mark]) => ({ path, mark })).slice(-viewedChangesLimit);
  }
  return next;
}

export function nextFilesPane(pane: AgentSession['filesPane'],
  { open, tab, tabs, treeHidden, width, expanded, file, fileTab = 'files', treeScroll, previewScroll, treeWidthPercent, changes }: Patch): NonNullable<AgentSession['filesPane']> {
  let files: NonNullable<typeof pane>['tabFiles'] = { ...pane?.tabFiles, ...(pane?.file ? { files: pane.file } : {}) };
  if (tabs) files = retainTabFiles(files, openPaneTabs(pane), tabs);
  const nextTabs = tabs ?? pane?.tabs;
  // A save can arrive after its tab closed; the next tab to take the name must not inherit it.
  if (file && (fileTab === 'files' || nextTabs?.includes(fileTab))) files[fileTab] = file;
  const shown = files[fileTab];
  if (shown && previewScroll?.path === shown.path) files[fileTab] = { ...shown, scroll: previewScroll.scroll };
  const { files: first, ...further } = files;
  return {
    open: open ?? pane?.open,
    tab: tab ?? pane?.tab,
    tabs: tabs ?? pane?.tabs,
    treeHidden: treeHidden ?? pane?.treeHidden,
    width: width ?? pane?.width,
    expanded: expanded ?? pane?.expanded ?? [],
    file: first,
    tabFiles: Object.keys(further).length ? further : undefined,
    treeScroll: treeScroll ?? pane?.treeScroll,
    treeWidthPercent: treeWidthPercent ?? pane?.treeWidthPercent,
    changes: changes ? mergeChanges(pane?.changes, changes) : pane?.changes,
  };
}
