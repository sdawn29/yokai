import { useId, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import type { AgentTurnView } from '@yokai/workbench-contract';
import { Card, ExpandIcon, IconButton, ImageIcon, Loading, Notice } from '@yokai/ui';
import { workbenchClient } from '../../../platform/client';
import { PictureModal } from './picture-viewer';

function TurnImage({ sessionId, turnId, path }: { sessionId: string; turnId: string; path: string }) {
  const name = path.slice(Math.max(path.lastIndexOf('/'), path.lastIndexOf('\\')) + 1);
  const [open, setOpen] = useState(false);
  const trigger = useId();
  const alt = `Picture the agent made: ${name}`;
  const image = useQuery({
    queryKey: ['turn-image', sessionId, turnId, path],
    queryFn: ({ signal }) => workbenchClient.agents.readTurnImage({ sessionId, turnId, path }, { signal }),
    staleTime: Infinity,
    retry: false,
  });
  return <Card icon={<ImageIcon size={16} className="shrink-0 text-subtle" />} title={<span title={path}>{name}</span>}
    actions={image.data && <IconButton id={trigger} label="Expand picture" aria-haspopup="dialog" onClick={() => setOpen(true)}><ExpandIcon size={16} /></IconButton>}>
    {image.data ? <div className="rule-t p-3">
      <img src={image.data.dataUrl} alt={alt} className="mx-auto block max-h-96 max-w-full object-contain" />
      <PictureModal title={name} label="Picture" url={image.data.dataUrl} alt={alt} open={open} onOpenChange={setOpen} trigger={trigger} closeLabel="Close expanded picture" />
    </div> : image.error ? <Notice role="status" form="line" className="rule-t px-3 py-2">Couldn’t show this picture. {image.error.message}</Notice>
      : <Loading size="line" className="rule-t px-3 py-2">Loading picture</Loading>}
  </Card>;
}

export function TurnImages({ sessionId, turn }: { sessionId: string; turn: AgentTurnView }) {
  return turn.images?.map((path) => <TurnImage key={path} sessionId={sessionId} turnId={turn.id} path={path} />);
}
