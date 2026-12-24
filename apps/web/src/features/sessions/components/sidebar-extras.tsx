import { useEffect, useState } from 'react';
import type { KeyboardEvent } from 'react';
import { useNavigate, useRouterState } from '@tanstack/react-router';
import { Button, createToaster, Modal, Toast, ToastClose, ToastRegion, ToastTitle, XIcon, IconButton } from '@yokai/ui';
import type { AgentSessionView } from '@yokai/workbench-contract';
import { useLayout } from '../../../app/layout-state';
import { onPhone, usePhone } from '../../../platform/client';
import { paths } from '../../../config/constants';
import { useShortcut } from '../../shortcuts';
import { useUpdateAgentSession } from '../data/agent-mutations';
import { useAgentSnapshot } from '../data/agent-queries';
import { useSessionPreview } from '../preview-state';
import { threadActivity, threadStatus } from '../thread-status';
import type { ThreadState } from '../thread-status';
import { ThreadDialogs } from './thread-dialogs';

const toaster = createToaster({ duration: 8000 });
/** What each thread was last seen asking, kept across pages so nothing is announced twice. */
const seen = new Map<string, ThreadState | undefined>();

/** Whether a thread other than the one open is waiting for an answer. */
export function useOthersWaiting() {
  const sessions = useAgentSnapshot().data?.sessions;
  const search = useRouterState({ select: (state) => state.location.search }) as { session?: string };
  return Boolean(sessions?.some((session) => session.id !== search.session && !session.archived && threadStatus(session)?.state === 'needs'));
}

/** What the sidebar needs whether or not it is in view: dialogs, the recent switcher and notices. */
export function SidebarExtras() {
  const sessions = useAgentSnapshot().data?.sessions;
  const search = useRouterState({ select: (state) => state.location.search }) as { session?: string };
  return <>
    <ThreadDialogs sessions={sessions ?? []} current={search.session} />
    <RecentThreads sessions={sessions ?? []} />
    <Notices sessions={sessions} current={search.session} />
  </>;
}

function RecentThreads({ sessions }: { sessions: AgentSessionView[] }) {
  const navigate = useNavigate();
  const [open, setOpen] = useState(false);
  const recent = sessions.filter(({ archived }) => !archived)
    .sort((a, b) => (threadActivity(b) ?? 0) - (threadActivity(a) ?? 0)).slice(0, 8);
  useShortcut('thread.recent', recent.length ? () => setOpen(true) : undefined);

  function arrows(event: KeyboardEvent<HTMLElement>) {
    if (event.key !== 'ArrowDown' && event.key !== 'ArrowUp') return;
    const rows = [...event.currentTarget.querySelectorAll('button')];
    const at = rows.indexOf(event.target as HTMLButtonElement);
    event.preventDefault();
    rows[(at + (event.key === 'ArrowDown' ? 1 : -1) + rows.length) % rows.length]?.focus();
  }

  return <Modal title="Recent threads" open={open} onOpenChange={setOpen} initialFocus="#recent-thread-1">
    <div className="mt-3 grid gap-0.5" onKeyDown={arrows}>
      {recent.map((session, index) => <button key={session.id} id={`recent-thread-${index}`} type="button" className="section-link w-full text-left"
        onClick={() => { setOpen(false); void navigate({ to: paths.home, search: { session: session.id } }); }}>
        <span className="min-w-0 flex-1 truncate">{session.title}</span>
        <span className="thread-meta">{threadStatus(session)?.label}</span>
      </button>)}
    </div>
  </Modal>;
}

function Notices({ sessions, current }: { sessions?: AgentSessionView[]; current?: string }) {
  const navigate = useNavigate();
  const update = useUpdateAgentSession();
  const phone = usePhone();
  const hidden = useLayout((state) => !state.leftOpen);
  const alerts = useLayout((state) => state.sidebarAlerts);
  const quiet = useLayout((state) => state.doNotDisturb);
  const archived = useSessionPreview((state) => state.archived);
  const noteArchived = useSessionPreview((state) => state.noteArchived);

  useEffect(() => {
    for (const session of sessions ?? []) {
      const state = threadStatus(session)?.state;
      const known = seen.has(session.id);
      const before = seen.get(session.id);
      seen.set(session.id, state);
      // On a phone a notice about the thread being read would cover its own buttons.
      if (!known || before === state || !hidden || !alerts || quiet || onPhone() && session.id === current) continue;
      const news = state === 'needs' ? 'needs you' : state === 'failed' ? 'failed' : state === 'unread' ? 'finished' : undefined;
      if (news) toaster(`${session.title} ${news}`, { data: 'open:' + session.id });
    }
  }, [sessions, hidden, alerts, quiet]);

  useEffect(() => {
    if (!archived) return;
    toaster(`Archived ${archived.title}`, { data: 'undo:' + archived.id });
    noteArchived(undefined);
  }, [archived, noteArchived]);

  return <ToastRegion toaster={toaster} side={phone ? 'top' : 'bottom'} align="end" expanded shortcut={null} className="thread-notices">
    {(item) => {
      const [kind, id = ''] = String(item.data).split(':');
      return <Toast className="ui-overlay-surface flex-nowrap items-center gap-2 rounded-surface px-3 py-2 text-ui shadow-overlay">
        <ToastTitle className="min-w-0 flex-1 truncate font-normal" />
        <Button onClick={() => {
          if (kind === 'undo') update.mutate({ sessionId: id, archived: false });
          else void navigate({ to: paths.home, search: { session: id } });
          toaster.dismiss(item.id);
        }}>{kind === 'undo' ? 'Undo' : 'Open'}</Button>
        <ToastClose render={<IconButton label="Dismiss"><XIcon size={16} /></IconButton>} />
      </Toast>;
    }}
  </ToastRegion>;
}
