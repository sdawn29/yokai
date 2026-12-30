import { use } from 'react';
import type { ReactNode } from 'react';
import { useQuery } from '@tanstack/react-query';
import { requestAddress, sameRequest } from '@yokai/workbench-contract';
import type { ThreadRequest } from '@yokai/workbench-contract';
import { ArrowRightIcon, HoverCard, HoverCardContent, HoverCardTrigger, StatusLabel } from '@yokai/ui';
import { linkOptions, RequestIcon, requestNoun, stateWords } from '../../../pull-requests';
import { ReplyContext, StreamingContext } from './context';

/** The request of the thread's own project that an address leads to, once it is known. */
export function useLinkedRequest(url: string | undefined): ThreadRequest | undefined {
  const { sessionId = '', requests, openRequest } = use(ReplyContext) ?? {};
  const streaming = use(StreamingContext);
  const address = openRequest && url && requestAddress(url) ? url : undefined;
  const known = address ? requests?.find((request) => sameRequest(request.url, address)) : undefined;
  // An address still arriving may be the start of a longer one.
  const { data } = useQuery({ ...linkOptions(sessionId, address ?? ''), enabled: Boolean(address) && !known && !streaming });
  return known ?? (address ? data ?? undefined : undefined);
}

/** A bare address becomes the title and number. Words the agent chose are kept. */
export function RequestLink({ request, href, children, onOpen }: { request: ThreadRequest; href: string; children?: ReactNode; onOpen(): void }) {
  const { title, number, mark, state, source, target } = request;
  const { label, indicator } = stateWords[state];
  const own = typeof children === 'string' && requestAddress(children) ? undefined : children;
  const words = own === undefined ? title : own;
  const [first, ...rest] = typeof words === 'string' ? words.split(' ') : [];
  return <HoverCard delay={450} closeDelay={160}>
    <HoverCardTrigger render={<a href={href} className="pr-link" aria-description={`${requestNoun(request)} ${number}, ${label.toLowerCase()}`}
      onClick={(event) => { event.preventDefault(); onOpen(); }}>
      {/* The icon never ends a line on its own. */}
      <span className="whitespace-nowrap"><RequestIcon state={state} className="me-1" />{first}</span>{typeof words === 'string' ? rest.length > 0 && ` ${rest.join(' ')}` : words}
      {own === undefined && <span className="text-subtle"> {mark}{number}</span>}
    </a>} />
    <HoverCardContent side="top">
      <div className="grid gap-2 p-3 text-xs">
        <p className="m-0 font-semibold wrap-anywhere">{title}</p>
        <StatusLabel indicator={indicator}>{label}</StatusLabel>
        <span className="flex min-w-0 flex-wrap items-center gap-1 text-subtle"><code className="wrap-anywhere">{source}</code><ArrowRightIcon size={12} /><code className="wrap-anywhere">{target}</code></span>
      </div>
    </HoverCardContent>
  </HoverCard>;
}
