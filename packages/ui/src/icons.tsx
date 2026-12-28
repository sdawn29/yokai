import catppuccin from '@iconify-json/catppuccin/icons.json';
import solar from '@iconify-json/solar/icons.json';
import type { SVGProps } from 'react';

export type IconProps = Omit<SVGProps<SVGSVGElement>, 'children' | 'width' | 'height'> & { size?: number | string };

const icons: Record<string, { body: string }> = solar.icons;

/**
 * Workbench glyphs are the Solar linear set: 1.5 px strokes with rounded caps and soft corners, which sit with the
 * squircle surfaces. One meaning has one glyph, at 16 px, or 12 px for chevrons and status shapes. They inherit their parent's color; icon-only controls own the accessible name. The markup comes
 * only from the pinned icon package; a name chooses an entry and never becomes part of it.
 */
function solarIcon(name: string) {
  const body = icons[`${name}-linear`]?.body;
  if (!body) throw new Error(`Solar has no linear icon named ${name}`);
  return drawn(body);
}

/** Solar has no bare plus, cross or line wrap, so these are drawn to its stroke. */
function drawn(body: string) {
  return function Icon({ size = 16, ...props }: IconProps) {
    return <svg viewBox="0 0 24 24" width={size} height={size} fill="none" aria-hidden="true" focusable="false"
      {...props} dangerouslySetInnerHTML={{ __html: body }} />;
  };
}
const stroke = (d: string) => drawn(`<path stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="1.5" d="${d}"/>`);

/** Solar has no brand marks, so this is Catppuccin's, on its own 16 px grid, in the text's color like its neighbors. */
const tanuki = (catppuccin.icons as Record<string, { body: string }>).gitlab!.body.replace(/stroke="#[0-9a-f]+"/i, 'stroke="currentColor"');
export function GitlabIcon({ size = 16, ...props }: IconProps) {
  return <svg viewBox="0 0 16 16" width={size} height={size} fill="none" aria-hidden="true" focusable="false"
    {...props} dangerouslySetInnerHTML={{ __html: tanuki }} />;
}

function mark(body: string) {
  return function Icon({ size = 16, ...props }: IconProps) {
    return <svg viewBox="0 0 16 16" width={size} height={size} fill="currentColor" aria-hidden="true" focusable="false"
      {...props} dangerouslySetInnerHTML={{ __html: body }} />;
  };
}
/** Primer's GitHub mark (MIT). */
export const GithubIcon = mark('<path d="M8 0C3.58 0 0 3.58 0 8c0 3.54 2.29 6.53 5.47 7.59.4.07.55-.17.55-.38 0-.19-.01-.82-.01-1.49-2.01.37-2.53-.49-2.69-.94-.09-.23-.48-.94-.82-1.13-.28-.15-.68-.52-.01-.53.63-.01 1.08.58 1.23.82.72 1.21 1.87.87 2.33.66.07-.52.28-.87.51-1.07-1.78-.2-3.64-.89-3.64-3.95 0-.87.31-1.59.82-2.15-.08-.2-.36-1.02.08-2.12 0 0 .67-.21 2.2.82.64-.18 1.32-.27 2-.27s1.36.09 2 .27c1.53-1.04 2.2-.82 2.2-.82.44 1.1.16 1.92.08 2.12.51.56.82 1.27.82 2.15 0 3.07-1.87 3.75-3.65 3.95.29.25.54.73.54 1.48 0 1.07-.01 1.93-.01 2.2 0 .21.15.46.55.38A8.01 8.01 0 0 0 16 8c0-4.42-3.58-8-8-8z"/>');
export const JiraIcon = mark('<path fill-rule="evenodd" d="M8 1l7 7-7 7-7-7zM8 5.5 5.500 8 8 10.5 10.500 8z"/>');

export const ArrowDownIcon = solarIcon('arrow-down');
export const ArrowLeftIcon = solarIcon('arrow-left');
export const ArrowUpIcon = solarIcon('arrow-up');
export const ArrowRightIcon = solarIcon('arrow-right');
export const MergeIcon = solarIcon('git-merge');
export const BranchIcon = solarIcon('git-branch');
/** A thread's own checkout: a folder on a branch of its own. */
export const WorktreeIcon = solarIcon('folder-git');
export const UserIcon = solarIcon('user');
export const LaptopIcon = solarIcon('laptop');
export const SummaryIcon = solarIcon('notes');
export const SubagentsIcon = solarIcon('users-group-rounded');
export const ForkIcon = solarIcon('branching-paths-up');
export const LockIcon = solarIcon('lock-keyhole');
export const ShieldKeyholeIcon = solarIcon('shield-keyhole');
export const PaletteIcon = solarIcon('palette');
export const LayersIcon = solarIcon('layers');
export const ArchiveIcon = solarIcon('archive-down-minimalistic');
export const CollapseIcon = solarIcon('quit-full-screen');
export const ExpandIcon = solarIcon('full-screen');
export const UndoIcon = solarIcon('undo-left-round');
export const RetryIcon = solarIcon('refresh');
export const DiffIcon = solarIcon('git-diff');
export const FilesPanelIcon = solarIcon('folder-with-files');
export const TreeIcon = solarIcon('folder-path-connect');
export const ListIcon = solarIcon('list');
export const BlocksIcon = solarIcon('widget');
export const CheckIcon = solarIcon('check');
export const ChevronDownIcon = solarIcon('alt-arrow-down');
export const ChevronLeftIcon = solarIcon('alt-arrow-left');
export const BrainIcon = solarIcon('brain');
export const ChevronRightIcon = solarIcon('alt-arrow-right');
export const CircleIcon = solarIcon('circle');
export const CircleCheckIcon = solarIcon('check-circle');
export const CircleDashedIcon = solarIcon('circle-dashed');
export const CircleXIcon = solarIcon('close-circle');
export const CommandIcon = solarIcon('command');
export const CopyIcon = solarIcon('copy');
export const ComposeIcon = solarIcon('pen-new-square');
export const CornerDownLeftIcon = solarIcon('arrow-left-down');
/** One set of dots for every row and toolbar menu. */
export const EllipsisIcon = drawn('<path fill="currentColor" d="M7 12a2 2 0 1 1-4 0a2 2 0 0 1 4 0Zm7 0a2 2 0 1 1-4 0a2 2 0 0 1 4 0Zm7 0a2 2 0 1 1-4 0a2 2 0 0 1 4 0Z"/>');
export const FileTextIcon = solarIcon('document-text');
export const ImageIcon = solarIcon('gallery');
export const PaperclipIcon = solarIcon('paperclip');
export const FolderAddIcon = solarIcon('folder-plus');
export const FolderIcon = solarIcon('folder');
/** Solar's open folder reads as a drawer at row size, so this one is drawn. */
export const FolderOpenIcon = stroke('M3 18V6.5A2 2 0 0 1 5 4.5h3.5l2.5 2.5h6a2 2 0 0 1 2 2v1.5M3 18l2.6-6.3a1.8 1.8 0 0 1 1.7-1.2H20a1.2 1.2 0 0 1 1.1 1.6L19 18.2a2 2 0 0 1-1.9 1.3H4.8A1.8 1.8 0 0 1 3 18Z');
export const GhostIcon = solarIcon('ghost');
export const GlobeIcon = solarIcon('global');
export const HouseIcon = solarIcon('home-2');
export const PanelLeftCloseIcon = solarIcon('panel-left-close');
export const PanelLeftOpenIcon = solarIcon('panel-left-open');
export const PanelRightCloseIcon = solarIcon('panel-right-close');
export const PanelRightOpenIcon = solarIcon('panel-right-open');
export const PlusIcon = stroke('M12 5v14M5 12h14');
export const SearchIcon = solarIcon('magnifier');
export const SettingsIcon = solarIcon('settings');
export const SlidersIcon = solarIcon('tuning-2');
export const HandIcon = solarIcon('hand');
export const LightningIcon = solarIcon('bolt');
export const ListChecksIcon = solarIcon('list-check');
export const PencilIcon = solarIcon('pen');
export const PinIcon = solarIcon('pin');
export const ShieldWarningIcon = solarIcon('shield-warning');
export const QuestionIcon = solarIcon('question-circle');
export const StopIcon = solarIcon('stop');
/** Solar has no terminal, so this one is drawn to its stroke: a window with a prompt. CodeIcon is for tools. */
export const TerminalIcon = drawn('<rect x="3" y="4.5" width="18" height="15" rx="4" stroke="currentColor" stroke-width="1.5"/><path stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="1.5" d="m7.5 10 2.5 2-2.5 2M12.5 14.5h4"/>');
export const CodeIcon = solarIcon('code-square');
/** A file drawn as it will be seen, against its source. */
export const EyeIcon = solarIcon('eye');
export const BellIcon = solarIcon('bell');
export const InfoIcon = solarIcon('info-circle');
export const PlugIcon = solarIcon('plug-circle');
export const BellOffIcon = solarIcon('bell-off');
export const ClockIcon = solarIcon('clock-circle');
export const MessageIcon = solarIcon('chat-round-line');
export const ZoomInIcon = solarIcon('magnifier-zoom-in');
export const ZoomOutIcon = solarIcon('magnifier-zoom-out');
export const MoveIcon = solarIcon('move');
export const TreeViewIcon = solarIcon('folder-tree');
export const TriangleAlertIcon = solarIcon('danger-triangle');
export const WrenchIcon = solarIcon('wrench');
export const XIcon = stroke('M6 6l12 12M18 6L6 18');
export const WrapIcon = stroke('M4 6h16M4 12h13a3 3 0 0 1 0 6h-4M4 18h5M15 16l-2 2 2 2');
export const TitleIcon = solarIcon('text-field');
export const TrashIcon = solarIcon('trash-bin-minimalistic');

/** Commits that leave for the remote, or arrive from it, rest against its line. */
export const PushIcon = stroke('M5 4h14M12 20V9M7.5 13.5L12 9l4.5 4.5');
export const PullIcon = stroke('M5 20h14M12 4v11M7.5 10.5L12 15l4.5-4.5');
/** Stashed changes coming back. */
export const UnstashIcon = solarIcon('layers-minimalistic');

/** Every row of a list at once: chevrons parting to open them, meeting to close them. */
export const UnfoldAllIcon = stroke('M7.5 9L12 4.5L16.5 9M7.5 15l4.5 4.5 4.5-4.5');
export const FoldAllIcon = stroke('M7.5 4.5L12 9l4.5-4.5M7.5 19.5L12 15l4.5 4.5');
