import { useId, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import type { AgentTurnView } from '@yokai/workbench-contract';
import { ExpandIcon, IconButton, Notice, Widget } from '@yokai/ui';
import { workbenchClient } from '../../../platform/client';
import { PictureLoading } from './picture-loading';
import { PictureModal } from './picture-viewer';
import { rememberSize } from './remembered-sizes';

function TurnImage({ sessionId, turnId, path }: { sessionId: string; turnId: string; path: string }) {
  const name = path.slice(Math.max(path.lastIndexOf('/'), path.lastIndexOf('\\')) + 1);
  const [open, setOpen] = useState(false);
  const trigger = useId();
  const alt = `Picture the agent made: ${name}`;
  const sizeKey = `picture:${turnId}:${path}`;
  const image = useQuery({
    queryKey: ['turn-image', sessionId, turnId, path],
    queryFn: ({ signal }) => workbenchClient.agents.readTurnImage({ sessionId, turnId, path }, { signal }),
    staleTime: Infinity,
    retry: false,
  });
  return <Widget actions={image.data && <IconButton id={trigger} label="Expand picture" aria-haspopup="dialog" onClick={() => setOpen(true)}><ExpandIcon size={16} /></IconButton>}>
    {image.data ? <div>
      <img src={image.data.dataUrl} alt={alt} title={path} className="block max-h-96 max-w-full rounded-field object-contain"
        onLoad={({ currentTarget }) => rememberSize(sizeKey, [currentTarget.naturalWidth, currentTarget.naturalHeight])} />
      <PictureModal title={name} label="Picture" url={image.data.dataUrl} alt={alt} open={open} onOpenChange={setOpen} trigger={trigger} closeLabel="Close expanded picture" />
    </div> : image.error ? <Notice role="status" form="line">Couldn’t show this picture. {image.error.message}</Notice>
      : <PictureLoading sizeKey={sizeKey} />}
  </Widget>;
}

export function TurnImages({ sessionId, turn }: { sessionId: string; turn: AgentTurnView }) {
  return turn.images?.map((path) => <TurnImage key={path} sessionId={sessionId} turnId={turn.id} path={path} />);
}
