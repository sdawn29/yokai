import { z } from 'zod';

/** In order of urgency: a thread's one icon takes the color of the first that any of its requests is in. */
export const requestStates = ['failed', 'ready', 'checking', 'review', 'draft', 'merged', 'closed'] as const;
export type RequestState = typeof requestStates[number];

export const threadRequestLimit = 50;
/** A pull or merge request as its host last described it. */
export const threadRequest = z.strictObject({
  url: z.string().max(2048),
  number: z.int().positive(),
  /** Stands before the number: `#`, or `!` on GitLab. */
  mark: z.enum(['#', '!']),
  title: z.string().min(1).max(256),
  source: z.string().max(256),
  target: z.string().max(256),
  state: z.enum(requestStates),
});
export type ThreadRequest = z.infer<typeof threadRequest>;

export interface RequestAddress { host: string; path: string; number: number }

/** What the address of a request's own page names. One of its files or comments is another place, and is nothing here. */
export function requestAddress(value: string): RequestAddress | undefined {
  const url = URL.parse(value);
  if (!url || (url.protocol !== 'https:' && url.protocol !== 'http:') || url.username || url.password || url.search || url.hash) return undefined;
  const [, path, number] = /^\/(.+?)\/(?:pull|-\/merge_requests)\/([1-9]\d{0,8})\/?$/.exec(url.pathname) ?? [];
  return path && number ? { host: url.host, path, number: Number(number) } : undefined;
}

/** Hosts and their projects are named in any case. */
export function sameRequest(a: string, b: string) {
  const [one, other] = [requestAddress(a), requestAddress(b)];
  return Boolean(one && other) && one!.number === other!.number && `${one!.host}/${one!.path}`.toLowerCase() === `${other!.host}/${other!.path}`.toLowerCase();
}
