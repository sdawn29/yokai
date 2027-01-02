import catppuccin from '@iconify-json/catppuccin/icons.json';
import {
  AppWindow, Archive, ArrowDown, ArrowDownToLine, ArrowLeft, ArrowRight, ArrowUp, ArrowUpToLine, Bell, BellOff, Blocks, BookOpen, Brain,
  Check, ChevronDown, ChevronLeft, ChevronRight, ChevronsDownUp, ChevronsUpDown, Circle, CircleCheck, CircleDashed,
  CircleQuestionMark, CircleX, Clock, Columns2, Command, Copy, CornerDownLeft, Download, Ellipsis, Eraser, Eye, FileDiff,
  FileText, Folder, FolderGit2, FolderOpen, FolderPlus, FolderTree, Folders, Gauge, Ghost, GitBranch, GitMerge, GitPullRequest, Globe,
  Hand, House, Image, Info, Laptop, Layers, Layers2, List, ListChecks, LockKeyhole, Maximize2,
  MessageCircle, Minimize2, Monitor, Moon, Move, MoveHorizontal, NotepadText, Palette, PanelLeftClose, PanelLeftOpen,
  PanelRightClose, PanelRightOpen, Paperclip, Pencil, Pin, Play, Plug, Plus, Power, RefreshCw, RotateCwSquare, Rows2, Search, Settings,
  Shield, ShieldAlert, SlidersHorizontal, Smartphone, Split, Square, SquareCode, Server, SquareMousePointer, SquarePen, SquareTerminal, Sun, Tablet, TextWrap,
  Trash2, TriangleAlert, Type, Redo2, Undo2, User, Users, Wrench, X, Zap, ZoomIn, ZoomOut,
} from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import type { SVGProps } from 'react';

export type IconProps = Omit<SVGProps<SVGSVGElement>, 'children' | 'width' | 'height'> & { size?: number | string };

/**
 * Workbench glyphs are Lucide icons, drawn at 1.5 px instead of Lucide's 2 px so they stay as light as the text beside
 * them. One meaning has one glyph, at 16 px, or 12 px for chevrons and status shapes. They inherit their parent's
 * color; icon-only controls own the accessible name.
 */
function lucide(Glyph: LucideIcon) {
  return function Icon({ size = 16, ...props }: IconProps) {
    return <Glyph size={size} strokeWidth={1.5} aria-hidden="true" focusable="false" {...props} />;
  };
}

/** Lucide has no brand marks, so this is Catppuccin's, on its own 16 px grid, in the text's color like its neighbors. */
const tanuki = (catppuccin.icons as Record<string, { body: string }>).gitlab!.body.replace(/stroke="#[0-9a-f]+"/i, 'stroke="currentColor"');
export function GitlabIcon({ size = 16, ...props }: IconProps) {
  return <svg viewBox="0 0 16 16" width={size} height={size} fill="none" aria-hidden="true" focusable="false"
    {...props} dangerouslySetInnerHTML={{ __html: tanuki }} />;
}

export const ArrowDownIcon = lucide(ArrowDown);
export const ArrowLeftIcon = lucide(ArrowLeft);
export const ArrowUpIcon = lucide(ArrowUp);
export const ArrowRightIcon = lucide(ArrowRight);
export const MergeIcon = lucide(GitMerge);
export const BranchIcon = lucide(GitBranch);
export const PullRequestIcon = lucide(GitPullRequest);
/** A thread's own checkout: a folder on a branch of its own. */
export const WorktreeIcon = lucide(FolderGit2);
export const UserIcon = lucide(User);
export const LaptopIcon = lucide(Laptop);
export const SummaryIcon = lucide(NotepadText);
export const SubagentsIcon = lucide(Users);
export const ForkIcon = lucide(Split);
export const LockIcon = lucide(LockKeyhole);
export const ShieldIcon = lucide(Shield);
export const PaletteIcon = lucide(Palette);
export const LayersIcon = lucide(Layers);
export const ArchiveIcon = lucide(Archive);
export const CollapseIcon = lucide(Minimize2);
export const ExpandIcon = lucide(Maximize2);
export const UndoIcon = lucide(Undo2);
/** The size a web page is shown at: as wide as its pane, or as another screen. */
export const FitWidthIcon = lucide(MoveHorizontal);
export const PhoneIcon = lucide(Smartphone);
export const TabletIcon = lucide(Tablet);
export const WindowIcon = lucide(AppWindow);
export const RotateIcon = lucide(RotateCwSquare);
/** Part of a web page, chosen by clicking it. */
export const PickElementIcon = lucide(SquareMousePointer);
export const ServerIcon = lucide(Server);
export const RedoIcon = lucide(Redo2);
export const RetryIcon = lucide(RefreshCw);
/** Closes Yokai and opens it again. */
export const RestartIcon = lucide(Power);
export const DiffIcon = lucide(FileDiff);
export const FilesPanelIcon = lucide(Folders);
export const ListIcon = lucide(List);
export const BlocksIcon = lucide(Blocks);
export const CheckIcon = lucide(Check);
export const ChevronDownIcon = lucide(ChevronDown);
export const ChevronLeftIcon = lucide(ChevronLeft);
export const BrainIcon = lucide(Brain);
export const ChevronRightIcon = lucide(ChevronRight);
export const CircleIcon = lucide(Circle);
export const CircleCheckIcon = lucide(CircleCheck);
export const CircleDashedIcon = lucide(CircleDashed);
export const CircleXIcon = lucide(CircleX);
export const CommandIcon = lucide(Command);
export const CopyIcon = lucide(Copy);
export const ComposeIcon = lucide(SquarePen);
export const CornerDownLeftIcon = lucide(CornerDownLeft);
/** One set of dots for every row and toolbar menu. */
export const EllipsisIcon = lucide(Ellipsis);
export const FileTextIcon = lucide(FileText);
export const ImageIcon = lucide(Image);
export const PaperclipIcon = lucide(Paperclip);
export const FolderAddIcon = lucide(FolderPlus);
export const FolderIcon = lucide(Folder);
export const FolderOpenIcon = lucide(FolderOpen);
/** How hard a model thinks. */
export const EffortIcon = lucide(Gauge);
/** How much a model can read at once. */
export const ContextIcon = lucide(BookOpen);
export const GhostIcon = lucide(Ghost);
export const GlobeIcon = lucide(Globe);
export const HouseIcon = lucide(House);
export const PanelLeftCloseIcon = lucide(PanelLeftClose);
export const PanelLeftOpenIcon = lucide(PanelLeftOpen);
export const PanelRightCloseIcon = lucide(PanelRightClose);
export const PanelRightOpenIcon = lucide(PanelRightOpen);
export const PlusIcon = lucide(Plus);
export const SearchIcon = lucide(Search);
export const SettingsIcon = lucide(Settings);
export const SlidersIcon = lucide(SlidersHorizontal);
export const HandIcon = lucide(Hand);
export const LightningIcon = lucide(Zap);
export const ListChecksIcon = lucide(ListChecks);
export const PencilIcon = lucide(Pencil);
export const PinIcon = lucide(Pin);
export const ShieldWarningIcon = lucide(ShieldAlert);
export const QuestionIcon = lucide(CircleQuestionMark);
export const StopIcon = lucide(Square);
/** A window with a prompt. CodeIcon is for tools. */
export const TerminalIcon = lucide(SquareTerminal);
export const CodeIcon = lucide(SquareCode);
/** A file drawn as it will be seen, against its source. */
export const EyeIcon = lucide(Eye);
export const BellIcon = lucide(Bell);
export const InfoIcon = lucide(Info);
export const PlugIcon = lucide(Plug);
export const BellOffIcon = lucide(BellOff);
export const ClockIcon = lucide(Clock);
export const MessageIcon = lucide(MessageCircle);
export const ZoomInIcon = lucide(ZoomIn);
export const ZoomOutIcon = lucide(ZoomOut);
export const MoveIcon = lucide(Move);
export const TreeViewIcon = lucide(FolderTree);
export const TriangleAlertIcon = lucide(TriangleAlert);
export const WrenchIcon = lucide(Wrench);
export const XIcon = lucide(X);
export const WrapIcon = lucide(TextWrap);
export const TitleIcon = lucide(Type);
export const PlayIcon = lucide(Play);
export const ExportIcon = lucide(Download);
/** The theme's modes. LaptopIcon is a Mac that runs threads. */
export const MoonIcon = lucide(Moon);
export const SunIcon = lucide(Sun);
export const MonitorIcon = lucide(Monitor);
/** How a diff is laid out. DiffIcon is the changes themselves. */
export const UnifiedViewIcon = lucide(Rows2);
export const SplitViewIcon = lucide(Columns2);
export const TrashIcon = lucide(Trash2);
/** Empties what is shown. TrashIcon deletes something for good. */
export const EraserIcon = lucide(Eraser);

/** Commits that leave for the remote, or arrive from it, rest against its line. */
export const PushIcon = lucide(ArrowUpToLine);
export const PullIcon = lucide(ArrowDownToLine);
/** Stashed changes coming back. */
export const UnstashIcon = lucide(Layers2);

/** Every row of a list at once: chevrons parting to open them, meeting to close them. */
export const UnfoldAllIcon = lucide(ChevronsUpDown);
export const FoldAllIcon = lucide(ChevronsDownUp);
