import { useQuery } from '@tanstack/react-query';
import { useNavigate } from '@tanstack/react-router';
import { ActionMenu, Button, ChevronDownIcon, FileTextIcon, FolderIcon, LaptopIcon, PencilIcon, SettingsIcon, Tooltip } from '@yokai/ui';
import type { ActionMenuItem } from '@yokai/ui';
import type { Preferences } from '@yokai/workbench-contract';
import { useSetPreferences, usePreferences } from '../../../app/preferences';
import { paths } from '../../../config/constants';
import { workbenchClient } from '../../../platform/client';

type Editor = Preferences['editor'];
const names: Record<Exclude<Editor, 'system'>, string> = {
  vscode: 'VS Code', cursor: 'Cursor', zed: 'Zed', windsurf: 'Windsurf', sublime: 'Sublime Text', xcode: 'Xcode',
};

/**
 * Opens a file in the editor last used, with the rest of the editors found on this computer in a menu beside it.
 * Choosing one from the menu opens the file there and saves it as the editor the button uses.
 */
export function EditorMenu({ open, onError }: { open(editor: Editor | 'folder'): Promise<unknown>; onError(error: unknown): void }) {
  const { editor } = usePreferences();
  const save = useSetPreferences();
  const navigate = useNavigate();
  const { data: installed = [] } = useQuery({ queryKey: ['editors'], queryFn: () => workbenchClient.app.listEditors(), staleTime: Infinity });
  const finder = navigator.userAgent.includes('Mac') ? 'Finder' : 'folder';
  const logo = (id: Editor, fallback: React.ReactNode) => {
    const icon = installed.find((found) => found.id === id)?.icon;
    return icon ? <img src={icon} alt="" draggable={false} className="size-4 min-w-4 shrink-0 object-contain" /> : fallback;
  };
  const items: ActionMenuItem[] = [
    { value: 'system', label: 'Default text editor', icon: <FileTextIcon size={16} />, checked: editor === 'system' },
    ...installed.filter(({ id }) => id !== 'system').map(({ id }) => ({
      value: id, label: names[id as Exclude<Editor, 'system'>], icon: logo(id, <PencilIcon size={16} />), checked: editor === id,
    })),
    { value: 'folder', label: `Show in ${finder}`, icon: <FolderIcon size={16} />, separated: true },
    { value: 'settings', label: 'Editor settings', icon: <SettingsIcon size={16} /> },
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
