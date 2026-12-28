import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { remote, workbenchClient } from '../../../platform/client';
import type { Fact } from '../components/composer-status';

interface Attempt { id: string; name: string; state: 'waiting' | 'done' | 'failed'; turn?: string }

/**
 * The MCP servers of a thread that wait for someone to sign in, as facts for its status line.
 * `turn` is the newest turn: a finished sign in is news only until the next one.
 */
export function useMcpSignIn({ project, thread, turn, elsewhere }: {
  project?: string; thread: string; turn?: string; elsewhere: boolean;
}): Fact[] {
  const client = useQueryClient();
  const [attempt, setAttempt] = useState<Attempt>();
  const [dismissed, setDismissed] = useState<readonly string[]>([]);
  const local = !remote && workbenchClient.mode === 'desktop';
  // A server says it needs a sign in as an agent connects to it, which no event reports.
  const { data } = useQuery({ queryKey: ['mcp', project, thread], enabled: !elsewhere && (local || remote), refetchInterval: 3000,
    queryFn: () => workbenchClient.mcp({ action: 'list', ...(project && { project }), thread }) });
  const login = useMutation({
    mutationFn: ({ id, revision }: { id: string; revision: string; name: string }) => workbenchClient.mcp({ action: 'login', id, revision }),
    onMutate: ({ id, name }) => setAttempt({ id, name, state: 'waiting' }),
    onSuccess: (_, { id, name }) => setAttempt({ id, name, state: 'done', turn }),
    onError: (_, { id, name }) => setAttempt({ id, name, state: 'failed' }),
    onSettled: () => client.invalidateQueries({ queryKey: ['mcp'] }),
  });
  if (elsewhere) return [];

  const dismiss = (id: string, name: string) => ({ label: 'Dismiss ' + name, run: () => {
    setDismissed((all) => [...all, id]);
    setAttempt((current) => current?.id === id ? undefined : current);
  } });
  if (!local) return (data?.summaries ?? []).filter((server) => server.effective && server.signIn && !dismissed.includes(server.id))
    .map(({ id, name }) => ({ id: 'mcp:' + id, tone: 'caution', text: `${name} needs sign in on the host Mac`, remove: dismiss(id, name) }));

  const servers = data?.servers ?? [];
  const signIn = (id: string, label: string) => {
    const server = servers.find((item) => item.id === id);
    // One browser sign in at a time.
    return server && attempt?.state !== 'waiting'
      ? [{ label, name: 'Sign in to ' + server.name, run: () => login.mutate(server) }] : undefined;
  };
  const facts: Fact[] = servers.filter((server) => server.effective && server.signIn && server.id !== attempt?.id && !dismissed.includes(server.id))
    .map(({ id, name }) => ({ id: 'mcp:' + id, tone: 'caution', text: `${name} needs sign in to use its tools`,
      actions: signIn(id, 'Sign in'), remove: dismiss(id, name) }));
  if (!attempt) return facts;
  const { id, name, state } = attempt;
  if (state === 'waiting') facts.push({ id: 'mcp:' + id, tone: 'busy', text: `Finish signing in to ${name} in your browser` });
  else if (state === 'failed') facts.push({ id: 'mcp:' + id, tone: 'danger', text: `Could not sign in to ${name}`,
    actions: signIn(id, 'Try again'), remove: dismiss(id, name) });
  else if (attempt.turn === turn) facts.push({ id: 'mcp:' + id, tone: 'info', text: `Signed in to ${name}. Its tools load with your next message.`,
    remove: { label: 'Dismiss ' + name, run: () => setAttempt(undefined) } });
  return facts;
}
