import { useEffect, useState } from 'react';
import type { CSSProperties, ReactNode } from 'react';
import { Link } from '@tanstack/react-router';
import { macWindowChrome } from '@yokai/workbench-contract';
import {
  BlocksIcon, Button, GhostIcon, HouseIcon, PanelLeftCloseIcon, PanelLeftOpenIcon,
  PanelRightOpenIcon, SearchIcon, SettingsIcon, Tooltip, WrenchIcon,
} from '@yokai/ui';
import { paths, shortcuts, sidebarLayout } from '../config/constants';
import { useSessionPreview } from '../features/sessions/preview-state';
import { nativeTrafficLights, subscribeToFullscreen, workbenchClient } from '../platform/client';
import { HistoryControls } from './history-controls';
import { useLayout } from './layout-state';
import { useSidebarLayout } from './sidebar-layout';
import { SidebarResizeHandle } from './sidebar-resize-handle';

interface SidebarStyles extends CSSProperties {
  '--left-width': string;
  '--right-width': string;
  '--traffic-light-inset': string;
  '--collapsed-toolbar-width': string;
  '--activity-rail-width': string;
}

const sections = [
  { name: 'Home', to: paths.home, icon: HouseIcon },
  { name: 'Extensions', to: paths.extensions, icon: BlocksIcon },
  { name: 'Tools', to: paths.tools, icon: WrenchIcon },
] as const;

export interface RightPane {
  content: ReactNode;
  open: boolean;
  onOpen: () => void;
}

interface WorkspaceFrameProps {
  section: typeof sections[number]['name'] | 'Settings';
  title: string;
  caption?: string;
  sidebar: ReactNode;
  children: ReactNode;
  rightPane?: RightPane;
  ownScroll?: boolean;
}

/** Section routes own their sidebar and can supply an optional utility pane. */
export function WorkspaceFrame({ section, title, caption, sidebar, rightPane, children, ownScroll = false }: WorkspaceFrameProps) {
  const leftOpen = useLayout((state) => state.leftOpen);
  const setLeftOpen = useLayout((state) => state.setLeftOpen);
  const setCommandOpen = useLayout((state) => state.setCommandOpen);
  const widths = useLayout((state) => state.sidebarWidths);
  const setWidth = useLayout((state) => state.setSidebarWidth);
  const [fullscreen, setFullscreen] = useState(false);
  useEffect(() => subscribeToFullscreen(setFullscreen), []);
  const resize = useSidebarLayout(leftOpen, Boolean(rightPane?.open), widths, nativeTrafficLights);
  const style: SidebarStyles = {
    '--left-width': resize.left.width + 'px',
    '--right-width': resize.right.width + 'px',
    '--traffic-light-inset': macWindowChrome.trafficLightInset + 'px',
    '--collapsed-toolbar-width': (nativeTrafficLights && !fullscreen
      ? macWindowChrome.minimumSidebarWidth : sidebarLayout.collapsedToolbarWidth) + 'px',
    '--activity-rail-width': sidebarLayout.activityRailWidth + 'px',
  };
  const lastHome = useSessionPreview((state) => state.lastHome);

  return <div className="workspace-shell" ref={resize.shellRef} style={style}
    data-native-traffic-lights={nativeTrafficLights} data-fullscreen={fullscreen} data-left-open={leftOpen}
    data-has-utility={Boolean(rightPane?.open)}
    data-left-docked={resize.leftDocked} data-right-docked={resize.rightDocked}>
    <aside id="workbench-sidebar" aria-label="Workbench sidebar">
      <header className="sidebar-header">
        <div className="sidebar-toolbar">
          <Button className="size-control shrink-0 px-0! text-muted" aria-expanded={leftOpen} aria-controls="section-sidebar"
            aria-label={leftOpen ? 'Collapse left sidebar' : 'Expand left sidebar'} onClick={() => setLeftOpen(!leftOpen)}>
            {leftOpen ? <PanelLeftCloseIcon size={16} aria-hidden="true" /> : <PanelLeftOpenIcon size={16} aria-hidden="true" />}
          </Button>
          <HistoryControls />
        </div>
      </header>
      <div className="sidebar-panes">
        <div className="activity-rail">
          <nav className="section-nav" aria-label="App sections">
            {sections.map(({ name, to, icon: Icon }) => <Tooltip key={name} text={name} side="right"><Link to={to}
              search={name === 'Home' ? lastHome : undefined}
              aria-label={name} aria-current={name === section ? 'page' : undefined}
              className="section-nav-link">
              <Icon size={16} />
            </Link></Tooltip>)}
          </nav>
          <footer className="activity-footer">
            <span role="img" aria-label="Yokai" className="grid size-control place-items-center rounded-control bg-raised">
              <GhostIcon size={15} />
            </span>
            <Tooltip text="Settings" side="right"><Link to={paths.settings} className="section-nav-link" aria-label="Settings"
              aria-current={section === 'Settings' ? 'page' : undefined}>
              <SettingsIcon size={16} />
            </Link></Tooltip>
          </footer>
        </div>
        <div id="section-sidebar" className="context-sidebar" hidden={!leftOpen} role="region" aria-label={section + ' sidebar'}>
          <div className="context-sidebar-content">{sidebar}</div>
          <div className="context-sidebar-brand" aria-hidden="true">Yokai</div>
        </div>
      </div>
      {leftOpen && resize.leftDocked && <SidebarResizeHandle side="left" paneId="workbench-sidebar"
        range={resize.left} onResize={(width) => setWidth('left', width)} />}
    </aside>

    <main className="workspace-main">
      <header className="workspace-header">
        <h1 className="min-w-0 truncate text-sm font-semibold tracking-tight">{title}</h1>
        <div className="flex shrink-0 items-center gap-1">
          {(caption || workbenchClient.mode === 'preview') && <span className="workspace-caption mr-1 text-xs text-muted">
            {workbenchClient.mode === 'preview' ? 'Web preview' : caption}
          </span>}
          <Tooltip text={nativeTrafficLights ? 'Command palette (⌘K)' : 'Command palette (Ctrl+K)'} side="bottom">
            <Button variant="secondary" className="text-muted" aria-label="Command palette" aria-haspopup="dialog"
              aria-keyshortcuts={'Meta+' + shortcuts.command.toUpperCase() + ' Control+' + shortcuts.command.toUpperCase()}
              onClick={() => setCommandOpen(true)}>
              <SearchIcon size={16} aria-hidden="true" />
              <span className="command-launcher-label">Command palette</span>
              <kbd className="ui-keycap command-launcher-shortcut" aria-hidden="true">{nativeTrafficLights ? '⌘ K' : 'Ctrl K'}</kbd>
            </Button>
          </Tooltip>
          {rightPane?.open && !resize.rightDocked && <Button className="text-muted"
            aria-controls="home-utility" aria-label="Jump to Browser and Files"
            onClick={() => document.getElementById('home-utility')?.querySelector<HTMLElement>('[role="tab"][aria-selected="true"]')?.focus()}>
            <PanelRightOpenIcon size={16} aria-hidden="true" />
          </Button>}
          {rightPane && !rightPane.open && <Button id="home-utility-open" className="px-1 text-muted"
            aria-label="Expand right sidebar" aria-expanded={false} aria-controls="home-utility"
            onClick={() => {
              rightPane.onOpen();
              requestAnimationFrame(() => document.getElementById('home-utility-close')?.focus());
            }}>
            <PanelRightOpenIcon size={16} aria-hidden="true" />
          </Button>}
        </div>
      </header>
      <div className="workspace-body" data-own-scroll={ownScroll}>{children}</div>
    </main>

    {rightPane && <aside id="home-utility" className="utility-pane" hidden={!rightPane.open} aria-label="Additional windows">
      {rightPane.content}
      {rightPane.open && resize.rightDocked && <SidebarResizeHandle side="right" paneId="home-utility"
        range={resize.right} onResize={(width) => setWidth('right', width)} />}
    </aside>}
  </div>;
}
