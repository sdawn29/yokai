import { useEffect, useRef, useState, Fragment } from 'react';
import type { CSSProperties, ReactNode } from 'react';
import { Link } from '@tanstack/react-router';
import { macWindowChrome } from '@yokai/workbench-contract';
import { BlocksIcon, Button, HouseIcon, PanelLeftCloseIcon, PanelLeftOpenIcon, PanelRightOpenIcon, SettingsIcon, Tooltip, WrenchIcon, ChevronRightIcon } from '@yokai/ui';
import { paths, sidebarLayout } from '../config/constants';
import { useSessionPreview } from '../features/sessions/preview-state';
import { ProviderUpdatesNotice } from '../features/settings/components/provider-updates';
import { useHint, useShortcut } from '../features/shortcuts';
import { nativeTrafficLights, subscribeToFullscreen, workbenchClient } from '../platform/client';
import { YokaiMark } from './yokai-mark';
import { HistoryControls } from './history-controls';
import { useLayout } from './layout-state';
import { usePaneDrag } from './pane-drag';
import { slidePane } from './pane-motion';
import { useSidebarLayout } from './sidebar-layout';
import { SidebarResizeHandle } from './sidebar-resize-handle';

interface SidebarStyles extends CSSProperties {
  '--left-width': string;
  '--right-width': string;
  '--traffic-light-inset': string;
  '--collapsed-toolbar-width': string;
  '--activity-rail-width': string;
  '--pane-left'?: string;
  '--pane-cover'?: number;
}

const sections = [
  { name: 'Home', to: paths.home, icon: HouseIcon, action: 'nav.home' },
  { name: 'Extensions', to: paths.extensions, icon: BlocksIcon, action: 'nav.extensions' },
  { name: 'Tools', to: paths.tools, icon: WrenchIcon, action: 'nav.tools' },
] as const;

function SectionLink({ name, to, icon: Icon, action, current, search }: typeof sections[number] & { current: boolean; search?: object }) {
  const hint = useHint(action);
  return <Tooltip text={name} shortcut={hint.text} side="right"><Link to={to} search={search}
    aria-label={name} aria-keyshortcuts={hint.aria} aria-current={current ? 'page' : undefined} className="section-nav-link">
    <Icon size={16} />
  </Link></Tooltip>;
}

/** Whether the right pane fills the window. `setFull` is absent when the pane is not docked. */
export interface PaneView { full: boolean; setFull?(full: boolean, animate?: boolean): void }

export interface RightPane {
  content: ReactNode | ((view: PaneView) => ReactNode);
  open: boolean;
  onOpen: () => void | Promise<void>;
  onClose: () => void | Promise<void>;
  size?: { sessionId: string; width?: number; onCommit(width: number): Promise<void> };
}

interface WorkspaceFrameProps {
  section: typeof sections[number]['name'] | 'Settings';
  title: string;
  /** Where this page sits, shown before the title, outermost first. */
  parent?: string | readonly string[];
  /** False when the page body carries the title as its heading. */
  heading?: boolean;
  actions?: ReactNode;
  sidebar: ReactNode;
  children: ReactNode;
  rightPane?: RightPane;
  ownScroll?: boolean;
}

/** Section routes own their sidebar and can supply an optional utility pane. */
export function WorkspaceFrame({ section, title, parent, heading = true, actions, sidebar, rightPane, children, ownScroll = false }: WorkspaceFrameProps) {
  const Title = heading ? 'h1' : 'span';
  const leftOpen = useLayout((state) => state.leftOpen);
  const setLeftOpen = useLayout((state) => state.setLeftOpen);
  const widths = useLayout((state) => state.sidebarWidths);
  const setWidth = useLayout((state) => state.setSidebarWidth);
  const [fullscreen, setFullscreen] = useState(false);
  const [resizing, setResizing] = useState<{ sessionId: string; width: number }>();
  useEffect(() => subscribeToFullscreen(setFullscreen), []);
  const paneSize = rightPane?.size;
  const paneWidth = resizing && resizing.sessionId === paneSize?.sessionId ? resizing.width : paneSize?.width;
  const resize = useSidebarLayout(leftOpen, Boolean(rightPane?.open), { left: widths.left, right: paneWidth ?? widths.right }, nativeTrafficLights);

  const [wantsFull, setFull] = useState(false);
  const canFull = Boolean(rightPane?.open) && resize.rightDocked;
  const full = wantsFull && canFull;
  // Closing the pane or narrowing the window ends full view for good. Another thread keeps it.
  useEffect(() => setFull(false), [rightPane?.open, resize.rightDocked]);
  useEffect(() => {
    if (!full) return;
    function leave(event: KeyboardEvent) {
      if (event.key !== 'Escape' || event.defaultPrevented) return;
      // A menu, dialog or field keeps Escape for itself.
      if (event.target instanceof Element && event.target.closest('input, textarea, [contenteditable], [role="menu"], [role="dialog"]')) return;
      setFull(false);
    }
    window.addEventListener('keydown', leave);
    return () => window.removeEventListener('keydown', leave);
  }, [full]);

  function resizeRight(width: number) {
    if (paneSize) setResizing({ sessionId: paneSize.sessionId, width });
    else setWidth('right', width);
  }

  // The pane ends where the left sidebar does, or the rail when that is shut.
  const leftEdge = resize.left.width;
  const sidebarShown = leftOpen && resize.leftDocked;
  const sliding = useRef(false);

  /** Takes the pane's edge to `to`, then applies the state that keeps it there. */
  function slide(from: number, to: number, apply: () => void) {
    const shell = resize.shellRef.current;
    if (!shell) return apply();
    sliding.current = true;
    void slidePane(shell, from, to, apply).finally(() => { sliding.current = false; });
  }

  function changeFull(next: boolean, animate?: boolean) {
    const shell = resize.shellRef.current;
    const pane = shell?.querySelector<HTMLElement>('#home-utility');
    if (!animate || !shell || !pane) return setFull(next);
    // A second press during a slide does not wait for it: finish it and go straight there.
    if (sliding.current) {
      pane.getAnimations().forEach((animation) => animation.finish());
      return setFull(next);
    }
    const bounds = shell.getBoundingClientRect();
    slide(pane.getBoundingClientRect().left - bounds.left, next ? leftEdge : bounds.width - resize.right.width, () => setFull(next));
  }

  const paneDrag = usePaneDrag({
    shellRef: resize.shellRef, leftEdge, narrowest: resize.right.min, widest: resize.right.max,
    snapWithin: sidebarLayout.workspaceMin / 2, full,
    onPreview: resizeRight,
    onFill: (from) => slide(from, leftEdge, () => { setFull(true); paneDrag.end(); }),
    onDock: (from, width) => {
      const shell = resize.shellRef.current;
      if (!shell) return;
      slide(from, shell.clientWidth - width, () => {
        setFull(false);
        paneDrag.end();
        if (paneSize) commitRight(width); else setWidth('right', width);
      });
    },
  });
  const { drag } = paneDrag;

  // The chosen width stays on screen: the thread's saved copy refreshes after the save resolves.
  function commitRight(width: number) {
    if (!paneSize) return;
    setResizing({ sessionId: paneSize.sessionId, width });
    void paneSize.onCommit(width);
  }
  const trafficLightInset = nativeTrafficLights && !fullscreen ? macWindowChrome.trafficLightInset : 0;
  const style: SidebarStyles = {
    '--left-width': resize.left.width + 'px',
    '--right-width': resize.right.width + 'px',
    '--traffic-light-inset': trafficLightInset + 'px',
    '--collapsed-toolbar-width': (sidebarLayout.collapsedToolbarWidth + trafficLightInset) + 'px',
    '--activity-rail-width': sidebarLayout.activityRailWidth + 'px',
    ...(drag ? { '--pane-left': drag.left + 'px', '--pane-cover': drag.cover } : {}),
  };
  const lastHome = useSessionPreview((state) => state.lastHome);

  useShortcut('view.leftSidebar', () => {
    resize.shellRef.current?.querySelector('#section-sidebar')?.removeAttribute('data-slide');
    setLeftOpen(!leftOpen);
  });
  useShortcut('view.rightSidebar', rightPane && (() => { void (rightPane.open ? rightPane.onClose() : rightPane.onOpen()); }));
  useShortcut('view.fullView', canFull ? () => changeFull(!full, true) : undefined);
  const leftHint = useHint('view.leftSidebar');
  const rightHint = useHint('view.rightSidebar');
  const settingsHint = useHint('app.settings');

  return <div className="workspace-shell" ref={resize.shellRef} style={style}
    data-native-traffic-lights={nativeTrafficLights} data-fullscreen={fullscreen} data-left-open={leftOpen}
    data-has-utility={Boolean(rightPane?.open)} data-pane-full={full}
    data-pane-drag={drag && (drag.over ? 'over' : 'docked')} data-pane-armed={drag?.armed}
    data-left-docked={resize.leftDocked} data-right-docked={resize.rightDocked}>
    <aside id="workbench-sidebar" aria-label="Workbench sidebar">
      <header className="sidebar-header">
        <div className="sidebar-toolbar">
          <div className="flex shrink-0 items-center gap-1">
            <Tooltip text={leftOpen ? 'Collapse left sidebar' : 'Expand left sidebar'} shortcut={leftHint.text} side="bottom"><Button className="size-control shrink-0 px-0! text-muted" aria-expanded={leftOpen} aria-controls="section-sidebar" aria-keyshortcuts={leftHint.aria}
              aria-label={leftOpen ? 'Collapse left sidebar' : 'Expand left sidebar'} onClick={(event) => {
                const panel = resize.shellRef.current?.querySelector<HTMLElement>('#section-sidebar');
                if (panel) {
                  panel.toggleAttribute('data-slide', event.detail > 0);
                  if (leftOpen) panel.style.setProperty('--closing-width', panel.offsetWidth + 'px');
                }
                setLeftOpen(!leftOpen);
              }}>
              {leftOpen ? <PanelLeftCloseIcon size={16} aria-hidden="true" /> : <PanelLeftOpenIcon size={16} aria-hidden="true" />}
            </Button></Tooltip>
            <span role="img" aria-label="Yokai" className="sidebar-brand">
              <YokaiMark />
              yokai
            </span>
          </div>
          <HistoryControls />
        </div>
      </header>
      <div className="sidebar-panes">
        <div className="activity-rail">
          <nav className="section-nav" aria-label="App sections">
            {sections.map((item) => <SectionLink key={item.name} {...item} current={item.name === section}
              search={item.name === 'Home' ? lastHome : undefined} />)}
          </nav>
          <footer className="activity-footer">
            <ProviderUpdatesNotice />
            <Tooltip text="Settings" shortcut={settingsHint.text} side="right"><Link to={paths.settings} className="section-nav-link" aria-label="Settings" aria-keyshortcuts={settingsHint.aria}
              aria-current={section === 'Settings' ? 'page' : undefined}>
              <SettingsIcon size={16} />
            </Link></Tooltip>
          </footer>
        </div>
        <div id="section-sidebar" className="context-sidebar" inert={!leftOpen || (full && !sidebarShown)} hidden={!leftOpen} role="region" aria-label={section + ' sidebar'}>
          <div className="context-sidebar-content">{sidebar}</div>
        </div>
      </div>
    </aside>

    <main className="workspace-main" inert={full}>
      <header className="workspace-header">
        <div className="flex min-w-0 items-center gap-1.5 text-ui">
          {(typeof parent === 'string' ? [parent] : parent ?? []).map((part) => <Fragment key={part}>
            <span className="max-w-40 shrink truncate text-subtle">{part}</span>
            <ChevronRightIcon size={13} className="shrink-0 text-subtle" />
          </Fragment>)}
          <Title className="min-w-0 truncate font-semibold">{title}</Title>
        </div>
        <div className="flex shrink-0 items-center gap-1">
          {workbenchClient.mode === 'preview' && <span className="workspace-caption mr-1 text-xs text-muted">Web preview</span>}
          {actions}
          {rightPane && !rightPane.open && <Tooltip text="Expand right sidebar" shortcut={rightHint.text} side="bottom"><Button id="home-utility-open" className="size-7 shrink-0 justify-center rounded-control! p-0 text-muted"
            aria-label="Expand right sidebar" aria-expanded={false} aria-controls="home-utility" aria-keyshortcuts={rightHint.aria}
            onClick={async () => {
              await rightPane.onOpen();
              requestAnimationFrame(() => document.getElementById('home-utility-close')?.focus());
            }}>
            <PanelRightOpenIcon size={16} aria-hidden="true" />
          </Button></Tooltip>}
        </div>
      </header>
      <div className="workspace-body" data-own-scroll={ownScroll}>{children}</div>
    </main>

    {rightPane && <aside id="home-utility" className="utility-pane" hidden={!rightPane.open} aria-label="Additional windows">
      {typeof rightPane.content === 'function' ? rightPane.content({ full, setFull: canFull ? changeFull : undefined }) : rightPane.content}
    </aside>}

    {sidebarShown && !full && !drag?.over && <SidebarResizeHandle side="left"
      range={resize.left} available={resize.available} onResize={(width) => setWidth('left', width)} />}
    {rightPane?.open && resize.rightDocked && <SidebarResizeHandle key={paneSize?.sessionId} side="right"
      range={resize.right} available={resize.available} onResize={resizeRight}
      onResizeCommit={paneSize ? commitRight : undefined}
      keep={sidebarLayout.workspaceMin + resize.left.width} full={full} onFullChange={setFull} onDragStart={paneDrag.start} />}
    {drag?.armed && <div className="pane-fill-hint" role="status">Release for full view</div>}
  </div>;
}
