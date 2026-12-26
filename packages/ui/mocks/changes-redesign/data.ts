export type Status = 'M' | 'A' | 'D' | 'U';
export interface Change { path: string; status: Status; added: number; removed: number; turn?: boolean; untracked?: boolean; hunks: [start: number, lines: string][] }

/** Each line starts with its sign. A hunk is numbered from its first line. */
export const changes: Change[] = [
  { path: 'apps/web/src/app/layout-state.ts', status: 'M', added: 1, removed: 3, turn: true, hunks: [
    [22, `   utilityTabs: WorkspacePaneTab[];
   diffView: 'unified' | 'split';
   commandOpen: boolean;
-  commandQuery: string;
   openViews: string[];
   /** The thread open most recently, reopened on the next launch. */
   lastThread?: string;`],
    [84, `   utilityTabs: [],
-  diffView: 'split',
-  commandQuery: '',
+  diffView: 'unified',
   commandOpen: false,
   openViews: [],`]] },
  { path: 'apps/web/src/app/style.css', status: 'M', added: 1, removed: 1, turn: true, hunks: [
    [109, `   .sidebar-panes { @apply relative flex min-h-0 flex-1; }
   .context-sidebar { @apply flex min-h-0 flex-1 flex-col; }
-  .sidebar-fixed { @apply flex shrink-0 items-center gap-1 px-2; }
+  .sidebar-fixed { @apply grid shrink-0 gap-0.5 px-2 pt-2 pb-1; }
   .sidebar-footer { @apply rule-t flex min-h-toolbar; }`]] },
  { path: 'apps/web/src/features/command-palette/search-launcher.tsx', status: 'A', added: 9, removed: 0, turn: true, untracked: true, hunks: [
    [1, `+import { SearchIcon } from '@yokai/ui';
+import { SidebarAction } from '../../app/sidebar';
+
+/** Opens the command palette from the sidebar. */
+export function SearchLauncher() {
+  const setOpen = useLayout((state) => state.setCommandOpen);
+  return <SidebarAction icon={<SearchIcon size={16} />}
+    onClick={() => setOpen(true)}>Search</SidebarAction>;
+}`]] },
  { path: 'apps/web/src/features/sessions/find-thread.tsx', status: 'D', added: 0, removed: 6, hunks: [
    [1, `-import { SearchField } from '@yokai/ui';
-
-export function FindThread({ value, onChange }: Props) {
-  return <SearchField label="Find a thread" shortcut="/"
-    value={value} onValueChange={onChange} />;
-}`]] },
  { path: 'docs/DESIGN.md', status: 'M', added: 2, removed: 1, hunks: [
    [20, ` ## Layout

-The sidebar starts with a field that finds a thread.
+The sidebar starts with two rows, New thread and Search.
+Search opens the command palette.

 Toolbars and headers are 44 px tall.`]] },
  { path: 'notes/todo.txt', status: 'A', added: 2, removed: 0, untracked: true, hunks: [
    [1, `+Ask about the phone layout
+Check the light theme`]] },
];

export const commits = [
  { hash: '4a383f7', files: [0, 1, 2, 3, 4], title: 'Bring back New thread and Search in the sidebar', age: '4m', pushed: false },
  { hash: '36cff22', files: [2, 0], title: 'Paired Macs, worktrees and a new composer', age: '1d', pushed: true },
  { hash: '55439ee', files: [4], title: 'Designs for the composer, sidebar and worktrees', age: '1d', pushed: true },
  { hash: '796232b', files: [1], title: 'Keep a long thread title inside its island on phones', age: '2d', pushed: true },
  { hash: '312670b', files: [1, 0], title: 'Show a Settings choice in full on phones', age: '2d', pushed: true },
];
