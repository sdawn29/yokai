import { animateChange } from './workbench-motion';
import { useLayoutEffect, useEffect, useRef, useState, Fragment } from 'react';
import type { CSSProperties, KeyboardEvent as ReactKeyboardEvent, ReactNode } from 'react';
import { Link, useNavigate, useRouterState } from '@tanstack/react-router';
import { macWindowChrome } from '@yokai/workbench-contract';
import { BlocksIcon, ChevronLeftIcon, ChevronRightIcon, ComposeIcon, PanelLeftCloseIcon, PanelLeftOpenIcon, PanelRightOpenIcon, Tooltip, IconButton, Button } from '@yokai/ui';
import { paths, sidebarLayout } from '../config/constants';
import { SidebarExtras, useOthersWaiting } from '../features/sessions';
import { useSessionPreview } from '../features/sessions/preview-state';
import { AppUpdateChip, AppUpdateDialog } from '../features/settings/components/app-update';
import { UpdatesDialog } from '../features/settings/components/provider-updates';
import { useHint, useShortcut } from '../features/shortcuts';
import { nativeTrafficLights, onPhone, remote, subscribeToFullscreen, usePhone, workbenchClient } from '../platform/client';
import { YokaiMark } from './yokai-mark';
import { HistoryControls } from './history-controls';
import { useLayout } from './layout-state';
import { usePaneDrag } from './pane-drag';
import { slidePane } from './pane-motion';
import { useLeaving } from './use-leaving';
import { useRooms } from './rooms';
import type { Room } from './rooms';
import { SettingsLink } from './settings-link';
import { useSidebarLayout } from './sidebar-layout';
import { SidebarResizeHandle } from './sidebar-resize-handle';

interface SidebarStyles extends CSSProperties {
  '--left-width': string;
  '--right-width': string;
  '--traffic-light-inset': string;
  '--collapsed-toolbar-width': string;
  '--peek-width': string;
  '--open-right-width': string;
  '--pane-left'?: string;
  '--pane-cover'?: number;
}

/** Whether the right pane fills the window. `setFull` is absent when the pane is not docked. */
export interface PaneView { full: boolean; /** Some of it shows though it is not open: a phone's right room being swiped in, or a pane sliding shut. */ peeking: boolean; setFull?(full: boolean, animate?: boolean): void }

export interface RightPane {
  content: ReactNode | ((view: PaneView) => ReactNode);
  open: boolean;
  onOpen: () => void | Promise<void>;
  onClose: () => void | Promise<void>;
  size?: { sessionId: string; width?: number; onCommit(width: number): Promise<void> };
}

interface WorkspaceFrameProps {
  section: 'Home' | 'Settings';
  title: string;
  /** Where this page sits, shown before the title, outermost first. */
  parent?: string | readonly (string | { label: string; onSelect(): void })[];
  /** False when the page body carries the title as its heading. */
  heading?: boolean;
  actions?: ReactNode;
  /** What a phone shows in place of the title, between its two buttons. Null shows nothing. */
  phoneTitle?: ReactNode;
  sidebar: ReactNode;
  children: ReactNode;
  rightPane?: RightPane;
  ownScroll?: boolean;
}

/** Section routes fill the one left sidebar and can supply an optional utility pane. */
export function WorkspaceFrame({ section, title, parent, heading = true, actions, phoneTitle, sidebar, rightPane, children, ownScroll = false }: WorkspaceFrameProps) {
  const Title = heading ? 'h1' : 'span';
  const leftOpen = useLayout((state) => state.leftOpen);
  const setLeftOpen = useLayout((state) => state.setLeftOpen);
  const widths = useLayout((state) => state.sidebarWidths);
  const setWidth = useLayout((state) => state.setSidebarWidth);
  const [fullscreen, setFullscreen] = useState(false);
  const [resizing, setResizing] = useState<{ sessionId: string; width: number }>();
  useEffect(() => subscribeToFullscreen(setFullscreen), []);
  const phone = usePhone();
  const othersWaiting = useOthersWaiting();
  const paneSize = rightPane?.size;
  const paneWidth = resizing && resizing.sessionId === paneSize?.sessionId ? resizing.width : paneSize?.width;
  const resize = useSidebarLayout(leftOpen, Boolean(rightPane?.open), { left: widths.left, right: paneWidth ?? widths.right }, nativeTrafficLights);

  // Narrowing the window would leave the pane lying over the conversation, so it shuts. Opening it again is asked for.
  const docked = useRef(resize.rightDocked);
  useEffect(() => {
    const was = docked.current;
    docked.current = resize.rightDocked;
    if (was && !resize.rightDocked && !phone && rightPane?.open) void rightPane.onClose();
  }, [resize.rightDocked]);

  const [wantsFull, setFull] = useState(false);
  const canFull = Boolean(rightPane?.open) && resize.rightDocked;
  const full = wantsFull && canFull;
  const paneOpen = Boolean(rightPane?.open);
  const paneKey = paneSize?.sessionId;
  // Opening another thread can show or hide the pane too, which is not the pane moving.
  const [pane, setPane] = useState({ open: paneOpen, key: paneKey, moved: false });
  if (pane.open !== paneOpen || pane.key !== paneKey) setPane({ open: paneOpen, key: paneKey, moved: pane.key === paneKey && !wantsFull });
  const paneLeaving = useLeaving(paneOpen && !phone, paneKey, 220) && pane.moved;
  // Closing the pane or narrowing the window ends full view for good. Another thread keeps it.
  useEffect(() => setFull(false), [rightPane?.open, resize.rightDocked]);
  useEffect(() => {
    if (!full) return;
    function leave(event: KeyboardEvent) {
      if (event.key !== 'Escape' || event.defaultPrevented) return;
      // A menu, dialog or field keeps Escape for itself.
      if (event.target instanceof Element && event.target.closest('input, textarea, [contenteditable], [role="menu"], [role="dialog"], [role="alertdialog"]')) return;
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
    '--open-right-width': resize.openRightWidth + 'px',
    '--peek-width': (widths.left ?? sidebarLayout.left.defaultMax) + 'px',
    ...(drag ? { '--pane-left': drag.left + 'px', '--pane-cover': drag.cover } : {}),
  };
  const room: Room | undefined = !phone ? undefined : leftOpen ? 'left' : rightPane?.open ? 'right' : 'page';
  const peeking = useRooms(resize.shellRef, room, (next) => {
    setLeftOpen(next === 'left');
    if (rightPane && rightPane.open !== (next === 'right')) void (next === 'right' ? rightPane.onOpen() : rightPane.onClose());
  });
  const previous = useRef({ leftOpen, width: resize.left.width });
  useLayoutEffect(() => {
    const before = previous.current;
    previous.current = { leftOpen, width: resize.left.width };
    // Keep window controls and the native drag region at their final coordinates.
    const main = resize.shellRef.current?.querySelector<HTMLElement>('.workspace-body');
    if (!main || before.leftOpen === leftOpen || !resize.leftDocked) return;
    const motion = animateChange(main, [{ marginInlineStart: (before.width - resize.left.width) + 'px' }, { marginInlineStart: '0px' }], 220);
    return () => motion?.cancel();
  }, [leftOpen, resize.left.width, resize.leftDocked, resize.shellRef]);
  // Movement answers a pointer. From the keyboard, panels change at once.
  useEffect(() => {
    const shell = resize.shellRef.current;
    if (!shell) return;
    const pointer = () => { shell.dataset.input = 'pointer'; };
    const keys = () => { shell.dataset.input = 'keys'; };
    window.addEventListener('pointerdown', pointer, true);
    window.addEventListener('keydown', keys, true);
    return () => {
      window.removeEventListener('pointerdown', pointer, true);
      window.removeEventListener('keydown', keys, true);
    };
  }, [resize.shellRef]);
  const drawnPane = useRef(pane);
  useLayoutEffect(() => {
    const before = drawnPane.current;
    drawnPane.current = pane;
    const shell = resize.shellRef.current;
    const body = shell?.querySelector<HTMLElement>('.workspace-body');
    if (!body || before === pane || !pane.moved || !resize.rightDocked || phone || shell!.dataset.input !== 'pointer') return;
    const motion = animateChange(body, [{ marginInlineEnd: (pane.open ? -1 : 1) * resize.openRightWidth + 'px' }, { marginInlineEnd: '0px' }], 220);
    return () => motion?.cancel();
    // Only the pane opening or closing starts it, not a new width.
  }, [pane]);
  const lastHome = useSessionPreview((state) => state.lastHome);

  const panelId = 'section-sidebar';
  /** `slide` animates the change, which only a pointer asks for. */
  function toggleLeft(slide: boolean) {
    const panel = resize.shellRef.current?.querySelector<HTMLElement>('#' + panelId);
    if (panel) {
      panel.toggleAttribute('data-slide', slide);
      if (leftOpen) panel.style.setProperty('--closing-width', panel.offsetWidth + 'px');
    }
    closePeek();
    setLeftOpen(!leftOpen);
  }
  useShortcut('view.leftSidebar', () => toggleLeft(false));

  // A hidden sidebar can be looked at over the workspace without taking its room back.
  const trigger = useLayout((state) => state.peekTrigger);
  const [peekState, setPeek] = useState<'pointer' | 'keys'>();
  const peek = leftOpen ? undefined : peekState;
  const peekTimer = useRef<number>(undefined);
  const stopPeek = () => window.clearTimeout(peekTimer.current);
  function closePeek() { stopPeek(); setPeek(undefined); }
  function enterPeek(from: 'edge' | 'button') {
    stopPeek();
    if (leftOpen || peek || trigger === 'keys' || (from === 'edge' && trigger !== 'edge')) return;
    peekTimer.current = window.setTimeout(() => setPeek('pointer'), 120);
  }
  function leavePeek() {
    stopPeek();
    // An open menu or preview keeps it there, as does a peek opened from the keyboard.
    if (!peek || peek === 'keys') return;
    peekTimer.current = window.setTimeout(() => {
      if (!resize.shellRef.current?.querySelector('#' + panelId + ' [aria-haspopup][data-popup-open]')) setPeek(undefined);
    }, 320);
  }
  useShortcut('view.peek', leftOpen ? undefined : () => (peek ? closePeek() : setPeek('keys')));
  const href = useRouterState({ select: (state) => state.location.href });
  // Going somewhere answers the question the peek was opened for.
  useEffect(closePeek, [href]);
  // On a phone the sidebar covers the page, so choosing something in it puts it away.
  useEffect(() => { if (onPhone()) setLeftOpen(false); }, [href, setLeftOpen]);
  useEffect(() => stopPeek, []);
  useEffect(() => {
    if (!peek) return;
    if (peek === 'keys') resize.shellRef.current?.querySelector<HTMLElement>('#' + panelId + ' [data-row]')?.focus();
    function escape(event: KeyboardEvent) {
      if (event.key === 'Escape' && !event.defaultPrevented) closePeek();
    }
    window.addEventListener('keydown', escape);
    return () => window.removeEventListener('keydown', escape);
  }, [peek]);

  /** Up and Down move between the sidebar's rows. */
  function arrows(event: ReactKeyboardEvent<HTMLElement>) {
    if (event.key !== 'ArrowDown' && event.key !== 'ArrowUp') return;
    const rows = [...event.currentTarget.querySelectorAll<HTMLElement>('[data-row]')].filter((row) => row.checkVisibility());
    const at = rows.indexOf(event.target as HTMLElement);
    if (at < 0) return;
    event.preventDefault();
    event.stopPropagation();
    rows[(at + (event.key === 'ArrowDown' ? 1 : -1) + rows.length) % rows.length]?.focus();
  }
  useShortcut('view.rightSidebar', rightPane && (() => { void (rightPane.open ? rightPane.onClose() : rightPane.onOpen()); }));
  useShortcut('view.fullView', canFull ? () => changeFull(!full, true) : undefined);
  const leftHint = useHint('view.leftSidebar');
  const rightHint = useHint('view.rightSidebar');
  const newHint = useHint('thread.new');
  const homeHint = useHint('nav.home');
  const toolsHint = useHint('nav.extensions');
  const navigate = useNavigate();

  return <div className="workspace-shell" ref={resize.shellRef} style={style}
    data-remote={remote || undefined} data-native-traffic-lights={nativeTrafficLights} data-fullscreen={fullscreen} data-left-open={phone || leftOpen}
    data-pane-moved={(!phone && pane.moved) || undefined}
    data-has-utility={Boolean(rightPane?.open)} data-pane-full={full}
    data-pane-drag={drag && (drag.over ? 'over' : 'docked')} data-pane-armed={drag?.armed}
    data-left-docked={phone || resize.leftDocked} data-right-docked={phone || resize.rightDocked}>
    <aside id="workbench-sidebar" aria-label="Workbench sidebar" data-room="left" tabIndex={phone ? -1 : undefined} inert={phone && room !== 'left'}>
      {/* A phone's left room brings its own. */}
      {!phone && <header className="sidebar-header">
        <div className="sidebar-toolbar">
          <div className="flex shrink-0 items-center gap-1">
            <IconButton label={leftOpen ? 'Collapse left sidebar' : 'Expand left sidebar'} shortcut={leftHint.text} side="bottom"
              aria-expanded={leftOpen} aria-controls={panelId} aria-keyshortcuts={leftHint.aria} onClick={(event) => toggleLeft(event.detail > 0)}
              onPointerEnter={() => enterPeek('button')} onPointerLeave={leavePeek}>
              {leftOpen ? <PanelLeftCloseIcon size={16} aria-hidden="true" /> : <PanelLeftOpenIcon size={16} aria-hidden="true" />}
            </IconButton>
            {!leftOpen && !phone && <IconButton label="New thread" shortcut={newHint.text} side="bottom"
              aria-keyshortcuts={newHint.aria} onClick={() => { void navigate({ to: paths.home, search: { session: 'new' } }); }}>
              <ComposeIcon size={16} aria-hidden="true" />
            </IconButton>}
          </div>
          {leftOpen && <HistoryControls />}
        </div>
      </header>}
      {!leftOpen && !phone && <div aria-hidden="true" className="sidebar-peek-edge" onPointerEnter={() => enterPeek('edge')} onPointerLeave={leavePeek} />}
      <div className="sidebar-panes">
        <div id={panelId} className="context-sidebar" data-peek={peek} inert={!phone && ((!leftOpen && !peek) || (full && !sidebarShown && !peek))}
          hidden={!phone && !leftOpen && !peek} role="region" aria-label={section + ' sidebar'} onKeyDown={arrows}
          // Choosing the page already open changes no address, and must put the sidebar away too.
          onClick={(event) => { if (onPhone() && (event.target as Element).closest('a')) setLeftOpen(false); }}
          onPointerEnter={stopPeek} onPointerLeave={leavePeek}>
          {sidebar}
          {!phone && <footer className="sidebar-footer">
            <Tooltip text="Home" shortcut={homeHint.text} side="top"><Link to={paths.home} search={lastHome} className="sidebar-home" aria-label="Home" aria-keyshortcuts={homeHint.aria}>
              <span role="img" aria-label="Yokai" className="sidebar-brand"><YokaiMark size={16} />yokai</span>
            </Link></Tooltip>
            <AppUpdateChip />
            <nav aria-label="App sections" className="flex gap-1">
                <Tooltip text="Tools" shortcut={toolsHint.text} side="top"><Link to={paths.settings} search={{ panel: 'tools' }} className="section-nav-link" aria-label="Tools"
                  aria-keyshortcuts={toolsHint.aria} activeProps={{ 'aria-current': 'page' }}><BlocksIcon size={16} /></Link></Tooltip>
              <SettingsLink current={section === 'Settings'} />
            </nav>
          </footer>}
        </div>
      </div>
    </aside>

    <main className="workspace-main" data-room="page" tabIndex={phone ? -1 : undefined} inert={phone ? room !== 'page' : full}>
      {phone ? <header className="phone-header">
        <span className="glass"><IconButton label={section === 'Settings' ? 'Settings pages' : othersWaiting ? 'Threads, one needs you' : 'Threads'} side="bottom"
          dot={othersWaiting && section !== 'Settings' ? 'caution' : undefined} onClick={() => setLeftOpen(true)}>{section === 'Settings' ? <ChevronLeftIcon size={16} /> : <PanelLeftOpenIcon size={16} />}</IconButton></span>
        {/* A page that has its own title needs no second one. */}
        {phoneTitle === undefined && heading ? <span className="glass"><Title className="truncate px-4 text-xs font-semibold">{title}</Title></span>
          : <><Title className="sr-only">{title}</Title>{phoneTitle && <span className="glass">{phoneTitle}</span>}</>}
        {rightPane ? <span className="glass"><IconButton id="home-utility-open" label="Workspace" side="bottom" onClick={() => void rightPane.onOpen()}><PanelRightOpenIcon size={16} /></IconButton></span>
          : <span className="size-control" />}
      </header> : <header className="workspace-header">
        <div className="flex min-w-0 items-center gap-2 text-ui">
          {(typeof parent === 'string' ? [parent] : parent ?? []).map((part) => <Fragment key={typeof part === 'string' ? part : part.label}>
            {typeof part === 'string' ? <span className="max-w-40 shrink truncate text-subtle">{part}</span>
              : <Button className="-mx-2 px-2 font-normal text-subtle hover:text-ink" onClick={part.onSelect}>{part.label}</Button>}
            <ChevronRightIcon size={12} className="shrink-0 text-subtle" />
          </Fragment>)}
          <Title className="min-w-0 truncate font-semibold">{title}</Title>
        </div>
        <div className="flex shrink-0 items-center gap-1">
          {workbenchClient.mode === 'preview' && <span className="workspace-caption mr-1 text-xs text-muted">Web preview</span>}
          {actions}
          {rightPane && !rightPane.open && <IconButton id="home-utility-open" label="Expand right sidebar" shortcut={rightHint.text} side="bottom"
            aria-expanded={false} aria-controls="home-utility" aria-keyshortcuts={rightHint.aria}
            onClick={async () => {
              await rightPane.onOpen();
              requestAnimationFrame(() => document.getElementById('home-utility-close')?.focus());
            }}>
            <PanelRightOpenIcon size={16} aria-hidden="true" />
          </IconButton>}
        </div>
      </header>}
      <div className="workspace-body" data-own-scroll={ownScroll}>{children}</div>
    </main>

    {rightPane && <aside id="home-utility" className="utility-pane" data-room="right" tabIndex={phone ? -1 : undefined} hidden={!phone && !rightPane.open} inert={phone ? room !== 'right' : !rightPane.open} aria-label="Additional windows">
      {typeof rightPane.content === 'function' ? rightPane.content({ full, peeking: peeking || paneLeaving, setFull: canFull ? changeFull : undefined }) : rightPane.content}
    </aside>}

    {sidebarShown && !full && !drag?.over && <SidebarResizeHandle side="left"
      range={resize.left} available={resize.available} onResize={(width) => setWidth('left', width)} />}
    {rightPane?.open && resize.rightDocked && <SidebarResizeHandle key={paneSize?.sessionId} side="right"
      range={resize.right} available={resize.available} onResize={resizeRight}
      onResizeCommit={paneSize ? commitRight : undefined}
      keep={sidebarLayout.workspaceMin + resize.left.width} full={full} onFullChange={setFull} onDragStart={paneDrag.start} />}
    {drag?.armed && <div className="pane-fill-hint" role="status">Release for full view</div>}
    <SidebarExtras />
    <UpdatesDialog />
    <AppUpdateDialog />
  </div>;
}
