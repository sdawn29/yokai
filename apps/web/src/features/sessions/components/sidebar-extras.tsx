import { useEffect, useState } from 'react';
import type { KeyboardEvent } from 'react';
import { useNavigate, useRouterState } from '@tanstack/react-router';
import { Button, createToaster, Modal, Toast, ToastClose, ToastRegion, ToastTitle, XIcon } from '@yokai/ui';
import type { AgentSessionView } from '@yokai/workbench-contract';
import { useLayout } from '../../../app/layout-state';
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

/** What the sidebar needs whether or not it is in view: dialogs, the recent switcher and notices. */
export function SidebarExtras() {
  const sessions = useAgentSnapshot().data?.sessions;
  const search = useRouterState({ select: (state) => state.location.search }) as { session?: string };
  return <>
    <ThreadDialogs sessions={sessions ?? []} current={search.session} />
    <RecentThreads sessions={sessions ?? []} />
    <Notices sessions={sessions} />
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

function Notices({ sessions }: { sessions?: AgentSessionView[] }) {
  const navigate = useNavigate();
  const update = useUpdateAgentSession();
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
      if (!known || before === state || !hidden || !alerts || quiet) continue;
      const news = state === 'needs' ? 'needs you' : state === 'failed' ? 'failed' : state === 'unread' ? 'finished' : undefined;
      if (news) toaster(`${session.title} ${news}`, { data: 'open:' + session.id });
    }
  }, [sessions, hidden, alerts, quiet]);

  useEffect(() => {
    if (!archived) return;
    toaster(`Archived ${archived.title}`, { data: 'undo:' + archived.id });
    noteArchived(undefined);
  }, [archived, noteArchived]);

  return <ToastRegion toaster={toaster} side="bottom" align="end" expanded shortcut={null} className="thread-notices">
    {(item) => {
      const [kind, id = ''] = String(item.data).split(':');
      return <Toast className="ui-overlay-surface flex-nowrap items-center gap-2 rounded-surface px-3 py-2 text-ui shadow-overlay">
        <ToastTitle className="min-w-0 flex-1 truncate font-normal" />
        <Button onClick={() => {
          if (kind === 'undo') update.mutate({ sessionId: id, archived: false });
          else void navigate({ to: paths.home, search: { session: id } });
          toaster.dismiss(item.id);
        }}>{kind === 'undo' ? 'Undo' : 'Open'}</Button>
        <ToastClose aria-label="Dismiss" className="ui-press grid size-control shrink-0 place-items-center rounded-control border-0 bg-transparent text-muted hover:bg-raised hover:text-ink">
          <XIcon size={13} />
        </ToastClose>
      </Toast>;
    }}
  </ToastRegion>;
}
