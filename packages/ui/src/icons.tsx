import {
  ArrowDownIcon as ArrowDown, ArrowRightIcon as ArrowRight, ArticleIcon as Article, GitBranchIcon as GitBranch, LaptopIcon as Laptop, ArrowsInSimpleIcon as ArrowsInSimple, ArrowsOutSimpleIcon as ArrowsOutSimple, ArrowClockwiseIcon as ArrowClockwise, ArrowElbowDownLeftIcon as ArrowElbowDownLeft, ArrowUpIcon as ArrowUp, CaretDownIcon as CaretDown, CaretLeftIcon as CaretLeft,
  CaretRightIcon as CaretRight, CheckIcon as Check, CheckCircleIcon as CheckCircle, CircleIcon as Circle, CircleDashedIcon as CircleDashed,
  CommandIcon as Command, CopyIcon as Copy, DotsThreeIcon as DotsThree, FileTextIcon as FileText, ImageIcon as Image, PaperclipIcon as Paperclip, FolderIcon as Folder,
  FolderPlusIcon as FolderPlus, GearIcon as Gear, GhostIcon as Ghost, GitDiffIcon as GitDiff, GlobeIcon as Globe, HouseIcon as House,
  MagnifyingGlassIcon as MagnifyingGlass, NotePencilIcon as NotePencil, PlusIcon as Plus, SidebarSimpleIcon as SidebarSimple, SlidersHorizontalIcon as SlidersHorizontal,
  SquaresFourIcon as SquaresFour, StopIcon as Stop, TerminalWindowIcon as TerminalWindow, TreeStructureIcon as TreeStructure, WarningIcon as Warning, WrenchIcon as Wrench,
  XIcon as X, XCircleIcon as XCircle, TextAaIcon as TextAa, TrashIcon as Trash,
  HandPalmIcon as HandPalm, LightningIcon as Lightning, ListChecksIcon as ListChecks, PencilSimpleIcon as PencilSimple,
  ShieldWarningIcon as ShieldWarning, QuestionIcon as Question,
} from '@phosphor-icons/react';
import type { Icon as Glyph, IconProps } from '@phosphor-icons/react';

/** Workbench glyphs inherit their parent's color. Icon-only controls own the accessible name. */
function decorate(Phosphor: Glyph, defaults?: IconProps) {
  return function Icon({ size = 16, ...props }: IconProps) {
    return <Phosphor aria-hidden="true" focusable="false" weight="regular" {...defaults} {...props} size={size} />;
  };
}

/* Phosphor has one sidebar glyph, so the right-hand controls mirror it. */
export const ArrowDownIcon = decorate(ArrowDown);
export const ArrowUpIcon = decorate(ArrowUp);
export const ArrowRightIcon = decorate(ArrowRight);
export const BranchIcon = decorate(GitBranch);
export const LaptopIcon = decorate(Laptop);
export const SummaryIcon = decorate(Article);
export const CollapseIcon = decorate(ArrowsInSimple);
export const ExpandIcon = decorate(ArrowsOutSimple);
export const RetryIcon = decorate(ArrowClockwise);
export const DiffIcon = decorate(GitDiff);
export const BlocksIcon = decorate(SquaresFour);
export const CheckIcon = decorate(Check);
export const ChevronDownIcon = decorate(CaretDown);
export const ChevronLeftIcon = decorate(CaretLeft);
export const ChevronRightIcon = decorate(CaretRight);
export const CircleIcon = decorate(Circle);
export const CircleCheckIcon = decorate(CheckCircle);
export const CircleDashedIcon = decorate(CircleDashed);
export const CircleXIcon = decorate(XCircle);
export const CommandIcon = decorate(Command);
export const CopyIcon = decorate(Copy);
export const ComposeIcon = decorate(NotePencil);
export const CornerDownLeftIcon = decorate(ArrowElbowDownLeft);
export const EllipsisIcon = decorate(DotsThree);
export const FileTextIcon = decorate(FileText);
export const ImageIcon = decorate(Image);
export const PaperclipIcon = decorate(Paperclip);
export const FolderAddIcon = decorate(FolderPlus);
export const FolderIcon = decorate(Folder);
export const GhostIcon = decorate(Ghost);
export const GlobeIcon = decorate(Globe);
export const HouseIcon = decorate(House);
export const PanelLeftCloseIcon = decorate(SidebarSimple);
export const PanelLeftOpenIcon = decorate(SidebarSimple);
export const PanelRightCloseIcon = decorate(SidebarSimple, { mirrored: true });
export const PanelRightOpenIcon = decorate(SidebarSimple, { mirrored: true });
export const PlusIcon = decorate(Plus);
export const SearchIcon = decorate(MagnifyingGlass);
export const SettingsIcon = decorate(Gear);
export const SlidersIcon = decorate(SlidersHorizontal);
export const HandIcon = decorate(HandPalm);
export const LightningIcon = decorate(Lightning);
export const ListChecksIcon = decorate(ListChecks);
export const PencilIcon = decorate(PencilSimple);
export const ShieldWarningIcon = decorate(ShieldWarning);
export const QuestionIcon = decorate(Question);
export const StopIcon = decorate(Stop);
export const TerminalIcon = decorate(TerminalWindow);
export const TreeViewIcon = decorate(TreeStructure);
export const TriangleAlertIcon = decorate(Warning);
export const WrenchIcon = decorate(Wrench);
export const XIcon = decorate(X);
export const TitleIcon = decorate(TextAa);
export const TrashIcon = decorate(Trash);
