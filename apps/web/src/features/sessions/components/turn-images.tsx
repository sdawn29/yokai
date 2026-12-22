import { useQuery } from '@tanstack/react-query';
import type { AgentTurnView } from '@yokai/workbench-contract';
import { Loading, Notice } from '@yokai/ui';
import { workbenchClient } from '../../../platform/client';

function TurnImage({ sessionId, turnId, path }: { sessionId: string; turnId: string; path: string }) {
  const name = path.slice(Math.max(path.lastIndexOf('/'), path.lastIndexOf('\\')) + 1);
  const image = useQuery({
    queryKey: ['turn-image', sessionId, turnId, path],
    queryFn: ({ signal }) => workbenchClient.agents.readTurnImage({ sessionId, turnId, path }, { signal }),
    staleTime: Infinity,
    retry: false,
  });
  return <figure className="m-0 flex min-w-0 flex-col gap-1">
    {image.data ? <img src={image.data.dataUrl} alt={`Picture the agent made: ${name}`}
      className="block max-h-96 max-w-full self-start rounded-control border border-solid border-line object-contain" />
      : image.error ? <Notice role="status" form="line">Couldn’t show this picture. {image.error.message}</Notice>
    : <Loading size="line">Loading picture</Loading>}
    <figcaption title={path} className="truncate text-caption text-muted">{name}</figcaption>
  </figure>;
}

export function TurnImages({ sessionId, turn }: { sessionId: string; turn: AgentTurnView }) {
  return turn.images?.map((path) => <TurnImage key={path} sessionId={sessionId} turnId={turn.id} path={path} />);
}
