import { useQuery } from '@tanstack/react-query';
import { useNavigate } from '@tanstack/react-router';
import { ActionMenu, Button, ChevronDownIcon, FileTextIcon, FolderIcon, LaptopIcon, PencilIcon, SettingsIcon, Tooltip } from '@yokai/ui';
import type { ActionMenuItem } from '@yokai/ui';
import type { Preferences, WorkspaceScope } from '@yokai/workbench-contract';
import { useSetPreferences, usePreferences } from '../../../app/preferences';
import { paths } from '../../../config/constants';
import { workbenchClient } from '../../../platform/client';

type Editor = Preferences['editor'];
const names: Record<Exclude<Editor, 'system'>, string> = {
  vscode: 'VS Code', cursor: 'Cursor', zed: 'Zed', windsurf: 'Windsurf', sublime: 'Sublime Text', xcode: 'Xcode',
};

/** The editors on this computer, each with its own icon. */
function useEditors() {
  const { data: installed } = useQuery({ queryKey: ['editors'], queryFn: () => workbenchClient.app.listEditors(), staleTime: Infinity });
  const logo = (id: Editor, fallback: React.ReactNode) => {
    const icon = installed?.find((found) => found.id === id)?.icon;
    return icon ? <img src={icon} alt="" draggable={false} className="size-4 min-w-4 shrink-0 object-contain" /> : fallback;
  };
  const found = installed?.flatMap(({ id }) => id === 'system' ? [] : [id]);
  const rows = (editor: Editor): ActionMenuItem[] => (found ?? []).map((id) =>
    ({ value: id, label: names[id], icon: logo(id, <PencilIcon size={16} />), checked: editor === id }));
  return { found, logo, rows };
}

const finder = navigator.userAgent.includes('Mac') ? 'Finder' : 'folder';
const otherRows: ActionMenuItem[] = [
  { value: 'folder', label: `Show in ${finder}`, icon: <FolderIcon size={16} />, separated: true },
  { value: 'settings', label: 'Editor settings', icon: <SettingsIcon size={16} /> },
];

/**
 * Opens a file in the editor last used, with the rest of the editors found on this computer in a menu beside it.
 * Choosing one from the menu opens the file there and saves it as the editor the button uses.
 */
export function EditorMenu({ open, onError }: { open(editor: Editor | 'folder'): Promise<unknown>; onError(error: unknown): void }) {
  const { editor } = usePreferences();
  const save = useSetPreferences();
  const navigate = useNavigate();
  const { logo, rows } = useEditors();
  const items: ActionMenuItem[] = [
    { value: 'system', label: 'Default text editor', icon: <FileTextIcon size={16} />, checked: editor === 'system' },
    ...rows(editor), ...otherRows,
  ];
  const label = editor === 'system' ? 'Default' : names[editor];
  return <div className="flex h-control shrink-0 items-center overflow-hidden rounded-control bg-raised
    [&_button:hover]:bg-selected [&_button[data-open]]:bg-selected [&_button]:rounded-none">
    <Tooltip text={`Open in ${editor === 'system' ? 'the default text editor' : label}`} side="bottom">
      <Button aria-label={`Open in ${label}`} className="h-control min-h-7! shrink-0 gap-2 px-2 text-xs whitespace-nowrap text-ink"
        onClick={() => void open(editor).catch(onError)}><span className="grid size-4 shrink-0 place-items-center">{logo(editor, <LaptopIcon size={16} />)}</span>{label}</Button>
    </Tooltip>
    <div className="flex h-full border-s border-line">
      <ActionMenu label="Choose editor" hint="Choose editor" items={items} trigger={<ChevronDownIcon size={12} />}
        onAction={(value) => {
          if (value === 'settings') return void navigate({ to: paths.settings, search: { panel: 'editor' } });
          const choice = value as Editor | 'folder';
          void open(choice).then(() => { if (choice !== 'folder') save.mutate({ editor: choice }); }, onError);
        }} />
    </div>
  </div>;
}

/**
 * Opens the project's folders in the editor last used, as a row of the Summary card. The system's text editor
 * cannot open a folder, so the first editor found stands in for it.
 */
export function OpenFolders({ scope, count, rowClass, onError }: { scope: WorkspaceScope; count: number; rowClass: string; onError(message?: string): void }) {
  const { editor } = usePreferences();
  const save = useSetPreferences();
  const navigate = useNavigate();
  const { found, logo, rows } = useEditors();
  // Waits for the list, so the row never changes its name under the pointer.
  if (!found) return null;
  const chosen = editor !== 'system' && found.includes(editor) ? editor : found[0];
  const open = (choice: Editor | 'folder') => {
    onError();
    void workbenchClient.app.openInEditor({ scope, editor: choice }).then(
      () => { if (choice !== 'folder' && choice !== editor) save.mutate({ editor: choice }); },
      (error: unknown) => onError(error instanceof Error ? error.message : 'Could not open the folder.'));
  };
  return <div className="flex items-center">
    <Button data-row="" className={`${rowClass} flex-1!`} onClick={() => open(chosen ?? 'folder')}>
      <span data-row-icon="" aria-hidden="true" className="grid size-4 shrink-0 place-items-center text-subtle">{chosen ? logo(chosen, <PencilIcon size={16} />) : <FolderIcon size={16} />}</span>
      <span data-row-text="" className="min-w-0 flex-1">{!chosen ? `Show in ${finder}` : count > 1 ? `Open ${count} folders in ${names[chosen]}` : `Open in ${names[chosen]}`}</span>
    </Button>
    <ActionMenu label="Choose editor" items={[...rows(chosen ?? 'system'), ...otherRows]} trigger={<ChevronDownIcon size={12} className="text-subtle" />}
      onAction={(value) => {
        if (value === 'settings') return void navigate({ to: paths.settings, search: { panel: 'editor' } });
        open(value as Editor | 'folder');
      }} />
  </div>;
}
