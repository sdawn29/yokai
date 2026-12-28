import { use, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { workbenchClient } from '../../../../platform/client';
import { pictureBox } from '../picture-loading';
import { rememberSize } from '../remembered-sizes';
import { ReplyContext } from './context';
import { fileTarget } from './links';
import { PlainButton, ImageIcon } from '@yokai/ui';

function Picture({ alt, queryKey, read }: {
  alt: string; queryKey: string[]; read(signal: AbortSignal): Promise<{ dataUrl: string }>;
}) {
  const image = useQuery({ queryKey, queryFn: ({ signal }) => read(signal), staleTime: Infinity, gcTime: 60_000, retry: false });
  const sizeKey = `picture:${queryKey.join(':')}`;
  return image.data ? <img src={image.data.dataUrl} alt={alt} className="block max-h-96 max-w-full rounded-control object-contain"
    onLoad={({ currentTarget }) => rememberSize(sizeKey, [currentTarget.naturalWidth, currentTarget.naturalHeight])} />
    // Spans only: a picture sits inside a paragraph.
    : <span role="status" className="inline-block max-w-full overflow-hidden text-xs text-muted" style={image.error ? undefined : pictureBox(sizeKey)}>
      {image.error ? `Couldn’t show this picture. ${image.error.message}` : 'Loading picture'}</span>;
}

/** A picture from the web is asked for only when you say so, since its address can carry what an agent has read. */
function WebPicture({ url, alt }: { url: URL; alt: string }) {
  const [load, setLoad] = useState(false);
  if (load) return <Picture alt={alt} queryKey={['reply-web-image', url.href]}
    read={(signal) => workbenchClient.agents.fetchReplyImage({ url: url.href }, { signal })} />;
  return <span className="inline-flex max-w-full flex-col items-start gap-1 rounded-control border border-solid border-line px-2 py-2 text-xs">
    <PlainButton className="inline-flex items-center gap-2 rounded-control px-2 py-0.5 text-ink hover:bg-raised" onClick={() => setLoad(true)}><ImageIcon size={16} />Load picture</PlainButton>
    <span className="wrap-anywhere text-muted">{url.href}</span>
  </span>;
}

export function ReplyImage({ src, alt = '' }: { src?: string; alt?: string }) {
  const sessionId = use(ReplyContext)?.sessionId;
  const url = src ? URL.parse(src) : undefined;
  if (sessionId && url?.protocol === 'https:' && !url.username && !url.password) return <WebPicture url={url} alt={alt} />;
  const file = src && !url ? fileTarget(src) : undefined;
  if (sessionId && file) return <Picture alt={alt} queryKey={['reply-image', sessionId, file.path]}
    read={(signal) => workbenchClient.agents.readReplyImage({ sessionId, path: file.path }, { signal })} />;
  return alt ? <span>{alt}</span> : null;
}
