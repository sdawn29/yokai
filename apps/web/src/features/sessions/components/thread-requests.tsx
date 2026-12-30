import { useState } from 'react';
import { useNavigate } from '@tanstack/react-router';
import { HoverCard, HoverCardContent, HoverCardTrigger, PlainButton } from '@yokai/ui';
import { openPaneTabs, requestStates } from '@yokai/workbench-contract';
import type { AgentSessionView, ThreadRequest } from '@yokai/workbench-contract';
import { paths } from '../../../config/constants';
import { workbenchClient } from '../../../platform/client';
import { RequestIcon, requestNoun, stateWords } from '../../pull-requests';

/** Opens a request beside its thread, or in the browser when the side pane cannot show it. */
function useOpenRequest(session: AgentSessionView) {
  const navigate = useNavigate();
  return async ({ url }: ThreadRequest) => {
    const { id: sessionId, filesPane, machine } = session;
    const shown = !machine && await workbenchClient.pullRequests.show({ scope: { kind: 'thread', sessionId }, url }).catch(() => false);
    if (!shown) return workbenchClient.agents.openReplyLink(url);
    const tabs = openPaneTabs(filesPane);
    await workbenchClient.agents.setWorkspaceFilesState({ sessionId, open: true, tab: 'requests', tabs: tabs.includes('requests') ? tabs : [...tabs, 'requests'] });
    await navigate({ to: paths.home, search: { session: sessionId } });
  };
}

/** One icon for every pull request of a thread, in the color of the most urgent. Pointing at it, and not at the row, lists them. */
export function ThreadRequests({ session, requests }: { session: AgentSessionView; requests: ThreadRequest[] }) {
  const open = useOpenRequest(session);
  const [listed, setListed] = useState(false);
  const sorted = [...requests].sort((a, b) => requestStates.indexOf(a.state) - requestStates.indexOf(b.state));
  const first = sorted[0]!;
  const { label, color } = stateWords[first.state];
  const count = `${requests.length} ${requestNoun(first)}${requests.length === 1 ? '' : 's'}`;
  const press = (request: ThreadRequest) => { setListed(false); void open(request).catch(() => {}); };
  return <HoverCard open={listed} onOpenChange={setListed} delay={150} closeDelay={160}>
    <HoverCardTrigger render={<PlainButton className="row-requests" aria-label={`${count} of ${session.title}, ${label.toLowerCase()}`} onClick={() => press(first)}>
      <RequestIcon state={first.state} className={color} /><span aria-hidden="true" className="min-w-4 text-end">{requests.length}</span>
    </PlainButton>} />
    <HoverCardContent>
      <ul role="list" aria-label={count} className="p-1 text-xs">{sorted.map((request) => <li key={request.url}>
        <PlainButton className="flex w-full items-start gap-2 rounded-control px-2 py-1 text-start hover:bg-raised" onClick={() => press(request)}>
          <RequestIcon state={request.state} className={`mt-px shrink-0 ${stateWords[request.state].color}`} />
          <span className="grid min-w-0 flex-1">
            <span className="truncate" title={request.title}>{request.title}</span>
            <span className="text-subtle"><span className="tabular-nums">{request.mark}{request.number}</span> <span className={stateWords[request.state].color}>{stateWords[request.state].label}</span></span>
          </span>
        </PlainButton></li>)}</ul>
    </HoverCardContent>
  </HoverCard>;
}
