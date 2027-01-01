import type { ReactNode } from 'react';
import { ActionMenu, BellIcon, BellOffIcon, ClockIcon, CollapseIcon, CommandIcon, ExpandIcon, EyeIcon, FolderIcon, MoveIcon, PanelLeftOpenIcon, SlidersIcon } from '@yokai/ui';
import { useLayout } from '../../../app/layout-state';
import type { PeekTrigger } from '../../../app/layout-state';
import { useQuiet } from '../../../app/quiet';
import { sidebarWidthChoices } from '../../../config/constants';
import { useProjects } from '../../projects';
import { useHint, useShortcut } from '../../shortcuts';
import { useSessionPreview } from '../preview-state';

/** The group of threads that belong to no project, kept open or closed like one. */
export const noProject = 'none';

const next = <Value,>(values: readonly Value[], value: Value) => values[(values.indexOf(value) + 1) % values.length]!;
export const widthNames = ['narrow', 'regular', 'wide'] as const;
const widthIcons = { narrow: <CollapseIcon size={16} />, regular: <PanelLeftOpenIcon size={16} />, wide: <ExpandIcon size={16} /> };
const triggerIcons: Record<PeekTrigger, ReactNode> = { edge: <MoveIcon size={16} />, button: <PanelLeftOpenIcon size={16} />, keys: <CommandIcon size={16} /> };
export const triggerNames: Record<PeekTrigger, string> = { edge: 'Edge and button', button: 'Button only', keys: 'Keyboard only' };

/** How the thread list is sorted, sized and peeked at: a button on the heading of the thread list. */
export function SidebarOptions() {
  const projects = useProjects().data ?? [];
  const sort = useLayout((state) => state.sidebarSort);
  const peekTrigger = useLayout((state) => state.peekTrigger);
  const alerts = useLayout((state) => state.sidebarAlerts);
  const [quiet, setQuiet] = useQuiet();
  const width = useLayout((state) => state.sidebarWidths.left);
  const setOptions = useLayout((state) => state.setSidebarOptions);
  const setWidth = useLayout((state) => state.setSidebarWidth);
  const projectExpansion = useSessionPreview((state) => state.projectExpansion);
  const setProjectExpansion = useSessionPreview((state) => state.setProjectExpansion);

  const currentWidth = widthNames.find((name) => sidebarWidthChoices[name] === width) ?? (width === undefined ? 'regular' : undefined);
  const chooseWidth = (name: typeof widthNames[number]) => setWidth('left', sidebarWidthChoices[name]);
  const groups = [...projects.map(({ id }) => id), noProject];
  const allShut = groups.every((id) => projectExpansion[id] === false);
  const runs = {
    recent: () => setOptions({ sidebarSort: sort === 'recent' ? 'projects' : 'recent' }),
    // The two settings with choices step to the next one from the keyboard.
    peek: () => setOptions({ peekTrigger: next(Object.keys(triggerNames) as PeekTrigger[], peekTrigger) }),
    width: () => chooseWidth(next(widthNames, currentWidth ?? 'wide')),
    collapse: () => setProjectExpansion(Object.fromEntries(groups.map((id) => [id, allShut]))),
    alerts: () => setOptions({ sidebarAlerts: !alerts }),
    quiet: () => setQuiet(!quiet),
  };
  useShortcut('sidebar.sortRecent', runs.recent);
  useShortcut('sidebar.peekMode', runs.peek);
  useShortcut('sidebar.width', runs.width);
  useShortcut('sidebar.collapseAll', runs.collapse);
  useShortcut('sidebar.alerts', runs.alerts);
  useShortcut('sidebar.quiet', runs.quiet);
  const hints = {
    recent: useHint('sidebar.sortRecent').text, peek: useHint('sidebar.peekMode').text, width: useHint('sidebar.width').text,
    collapse: useHint('sidebar.collapseAll').text, alerts: useHint('sidebar.alerts').text, quiet: useHint('sidebar.quiet').text,
  };

  return <ActionMenu label="Sidebar options" trigger={<SlidersIcon size={16} />}
    onAction={(value) => runs[value as keyof typeof runs]?.()} items={[
      { value: 'recent', label: 'Sort by recent', shortcut: hints.recent, icon: <ClockIcon size={16} />, checked: sort === 'recent' },
      { value: 'peek', label: 'Peek', shortcut: hints.peek, icon: <EyeIcon size={16} />, choices: {
        value: peekTrigger, onChoose: (value) => setOptions({ peekTrigger: value as PeekTrigger }),
        options: (Object.keys(triggerNames) as PeekTrigger[]).map((value) => ({ value, label: triggerNames[value], icon: triggerIcons[value], tone: 'neutral' as const })),
      } },
      { value: 'width', label: 'Width', shortcut: hints.width, icon: <ExpandIcon size={16} />, choices: {
        value: currentWidth ?? '', onChoose: (value) => chooseWidth(value as typeof widthNames[number]),
        options: widthNames.map((value) => ({ value, label: value[0]!.toUpperCase() + value.slice(1), icon: widthIcons[value], tone: 'neutral' as const })),
      } },
      { value: 'collapse', label: allShut ? 'Expand all projects' : 'Collapse all projects', shortcut: hints.collapse, icon: <FolderIcon size={16} /> },
      { value: 'alerts', label: 'Alerts while hidden', shortcut: hints.alerts, icon: <BellIcon size={16} />, checked: alerts, separated: true },
      { value: 'quiet', label: 'Do not disturb', shortcut: hints.quiet, icon: <BellOffIcon size={16} />, checked: quiet },
    ]} />;
}
