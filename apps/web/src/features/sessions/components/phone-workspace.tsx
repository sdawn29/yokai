import { useLayoutEffect, useRef } from 'react';
import type { ReactNode } from 'react';
import { ActionMenu, BaseButton, IconButton, PanelRightCloseIcon, PlusIcon, XIcon } from '@yokai/ui';
import type { ActionMenuItem } from '@yokai/ui';

export interface PhonePlace { id: string; label: string; icon: ReactNode; current: boolean; onShow(): void }

/** A phone's right room: one view of the workspace under floating buttons, and a dock to change it. */
export function PhoneWorkspace({ branch, optionsRef, places, more, moreCurrent, onMore, onClose, children }: {
  branch: ReactNode;
  /** Where the view being shown puts its own options, at the end of the header. */
  optionsRef(element: HTMLElement | null): void;
  places: readonly PhonePlace[];
  more: readonly ActionMenuItem[];
  /** The view being shown came from More. */
  moreCurrent: boolean;
  onMore(value: string): void;
  onClose(): void;
  children: ReactNode;
}) {
  return <>
    <div className="phone-view">{children}</div>
    <header className="phone-header">
      <span className="glass"><IconButton id="home-utility-close" label="Back to chat" side="bottom" onClick={onClose}><PanelRightCloseIcon size={16} /></IconButton></span>
      {branch}
      <span ref={optionsRef} className="grid min-w-control justify-items-end" />
    </header>
    <nav aria-label="Workspace views" className="glass workspace-dock">
      {places.map(({ id, label, icon, current, onShow }) => <BaseButton key={id} type="button" className="ui-press" aria-current={current ? 'page' : undefined} onClick={onShow}>{icon}{label}</BaseButton>)}
      <span data-current={moreCurrent || undefined}><ActionMenu label="More" side="top" trigger={<><PlusIcon size={22} />More</>} items={more} onAction={onMore} /></span>
    </nav>
  </>;
}

/** The open tabs of one kind, each with its own way to close, and a button for another. */
export function PhoneTabs({ label, tabs, value, onShow, onClose, addLabel, onAdd }: {
  label: string;
  tabs: readonly { value: string; label: string; icon: ReactNode }[];
  value: string;
  onShow(value: string): void;
  onClose(value: string): void;
  addLabel: string;
  /** Absent when no more can be opened. */
  onAdd?: () => void;
}) {
  const strip = useRef<HTMLUListElement>(null);
  // Not `scrollIntoView`, which would also move the strip of rooms.
  useLayoutEffect(() => {
    const current = strip.current?.querySelector<HTMLElement>('[data-current]');
    if (strip.current && current) strip.current.scrollLeft = current.offsetLeft - 20;
  }, [value, tabs.length]);
  return <ul ref={strip} aria-label={label} className="phone-chips relative shrink-0">
    {tabs.map((tab) => <li key={tab.value} data-current={tab.value === value || undefined} className="phone-tab">
      <BaseButton type="button" aria-current={tab.value === value ? 'true' : undefined} onClick={() => onShow(tab.value)}>{tab.icon}{tab.label}</BaseButton>
      <IconButton label={`Close ${tab.label}`} onClick={() => onClose(tab.value)}><XIcon size={16} /></IconButton>
    </li>)}
    {onAdd && <li><IconButton label={addLabel} onClick={onAdd}><PlusIcon size={16} /></IconButton></li>}
  </ul>;
}
