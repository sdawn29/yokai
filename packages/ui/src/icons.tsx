import {
  ArrowDown, ArrowUp, Blocks, Check, ChevronDown, ChevronLeft, ChevronRight, Circle, CircleCheck, CircleDashed,
  CircleX, Command, CornerDownLeft, Ellipsis, FileCode, FileText, Folder, FolderPlus, Ghost, Globe, House, PanelLeftClose,
  PanelLeftOpen, PanelRightClose, PanelRightOpen, Plus, Search, Settings, SlidersHorizontal, Square, SquarePen,
  SquareTerminal, TriangleAlert, Wrench, X,
} from 'lucide-react';
import type { LucideIcon, LucideProps } from 'lucide-react';

/** Workbench glyphs inherit their parent's color. Icon-only controls own the accessible name. */
function decorate(Glyph: LucideIcon) {
  return function Icon({ size = 16, ...props }: LucideProps) {
    return <Glyph aria-hidden="true" focusable="false" strokeWidth={1.5} absoluteStrokeWidth {...props} size={size} />;
  };
}

export const ArrowDownIcon = decorate(ArrowDown);
export const ArrowUpIcon = decorate(ArrowUp);
export const BlocksIcon = decorate(Blocks);
export const CheckIcon = decorate(Check);
export const ChevronDownIcon = decorate(ChevronDown);
export const ChevronLeftIcon = decorate(ChevronLeft);
export const ChevronRightIcon = decorate(ChevronRight);
export const CircleIcon = decorate(Circle);
export const CircleCheckIcon = decorate(CircleCheck);
export const CircleDashedIcon = decorate(CircleDashed);
export const CircleXIcon = decorate(CircleX);
export const CommandIcon = decorate(Command);
export const ComposeIcon = decorate(SquarePen);
export const CornerDownLeftIcon = decorate(CornerDownLeft);
export const EllipsisIcon = decorate(Ellipsis);
export const FileCodeIcon = decorate(FileCode);
export const FileTextIcon = decorate(FileText);
export const FolderAddIcon = decorate(FolderPlus);
export const FolderIcon = decorate(Folder);
export const GhostIcon = decorate(Ghost);
export const GlobeIcon = decorate(Globe);
export const HouseIcon = decorate(House);
export const PanelLeftCloseIcon = decorate(PanelLeftClose);
export const PanelLeftOpenIcon = decorate(PanelLeftOpen);
export const PanelRightCloseIcon = decorate(PanelRightClose);
export const PanelRightOpenIcon = decorate(PanelRightOpen);
export const PlusIcon = decorate(Plus);
export const SearchIcon = decorate(Search);
export const SettingsIcon = decorate(Settings);
export const SlidersIcon = decorate(SlidersHorizontal);
export const StopIcon = decorate(Square);
export const TerminalIcon = decorate(SquareTerminal);
export const TriangleAlertIcon = decorate(TriangleAlert);
export const WrenchIcon = decorate(Wrench);
export const XIcon = decorate(X);
