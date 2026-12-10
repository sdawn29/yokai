import {
  Add01Icon, ArrowDown01Icon, ArrowLeft01Icon, ArrowRight01Icon, ArrowUp02Icon, Cancel01Icon,
  FileCodeIcon as FileCode, FileTextIcon as FileText, Folder01Icon, FolderAddIcon as FolderAdd, GhostIcon as Ghost,
  GlobalIcon, Home01Icon, NoteEditIcon, PanelLeftCloseIcon as PanelLeftClose,
  PanelLeftOpenIcon as PanelLeftOpen, PanelRightCloseIcon as PanelRightClose,
  PanelRightOpenIcon as PanelRightOpen, PuzzleIcon, Search01Icon, Settings01Icon,
  SlidersHorizontalIcon, StopIcon as Stop,
  TerminalIcon as Terminal, Tick02Icon, WrenchIcon as Wrench,
} from '@hugeicons/core-free-icons';
import { HugeiconsIcon } from '@hugeicons/react';
import type { HugeiconsIconProps, IconSvgElement } from '@hugeicons/react';

type IconProps = Omit<HugeiconsIconProps, 'icon' | 'altIcon' | 'showAlt'>;

/** Workbench glyphs inherit their parent's color. Icon-only controls own the accessible name. */
function decorate(icon: IconSvgElement) {
  return function Icon({ size = 16, ...props }: IconProps) {
    return <HugeiconsIcon aria-hidden="true" color="currentColor" strokeWidth={1.5}
      absoluteStrokeWidth {...props} icon={icon} size={size} />;
  };
}

export const ComposeIcon = decorate(NoteEditIcon);
export const ArrowUpIcon = decorate(ArrowUp02Icon);
export const BlocksIcon = decorate(PuzzleIcon);
export const CheckIcon = decorate(Tick02Icon);
export const ChevronDownIcon = decorate(ArrowDown01Icon);
export const ChevronLeftIcon = decorate(ArrowLeft01Icon);
export const ChevronRightIcon = decorate(ArrowRight01Icon);
export const FileCodeIcon = decorate(FileCode);
export const FileTextIcon = decorate(FileText);
export const FolderAddIcon = decorate(FolderAdd);
export const FolderIcon = decorate(Folder01Icon);
export const GhostIcon = decorate(Ghost);
export const GlobeIcon = decorate(GlobalIcon);
export const HouseIcon = decorate(Home01Icon);
export const PanelLeftCloseIcon = decorate(PanelLeftClose);
export const PanelLeftOpenIcon = decorate(PanelLeftOpen);
export const PanelRightCloseIcon = decorate(PanelRightClose);
export const PanelRightOpenIcon = decorate(PanelRightOpen);
export const PlusIcon = decorate(Add01Icon);
export const SearchIcon = decorate(Search01Icon);
export const SettingsIcon = decorate(Settings01Icon);
export const SlidersIcon = decorate(SlidersHorizontalIcon);
export const StopIcon = decorate(Stop);
export const TerminalIcon = decorate(Terminal);
export const WrenchIcon = decorate(Wrench);
export const XIcon = decorate(Cancel01Icon);
