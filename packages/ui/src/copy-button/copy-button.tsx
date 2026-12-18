import { useEffect, useState } from 'react';
import { Button } from '../button/button';
import { CheckIcon, CopyIcon, TriangleAlertIcon } from '../icons';

const feedback = { idle: '', copied: 'Copied', failed: 'Copy failed' };

/** A small icon button that copies, then shows for two seconds whether it worked. */
export function CopyButton({ label, onCopy, className = '' }: {
  label: string;
  onCopy(): Promise<unknown>;
  className?: string;
}) {
  const [status, setStatus] = useState<keyof typeof feedback>('idle');

  useEffect(() => {
    if (status === 'idle') return;
    const timeout = setTimeout(() => setStatus('idle'), 2000);
    return () => clearTimeout(timeout);
  }, [status]);

  return <>
    <Button type="button" aria-label={label} title={feedback[status] || 'Copy'}
      className={`size-control min-h-control! shrink-0 justify-center rounded-control p-0 text-subtle hover:bg-raised hover:text-ink ${className}`}
      onClick={async () => {
        try {
          await onCopy();
          setStatus('copied');
        } catch {
          setStatus('failed');
        }
      }}>
      {status === 'copied' ? <CheckIcon size={14} className="ui-feedback text-positive" />
        : status === 'failed' ? <TriangleAlertIcon size={14} className="ui-feedback text-danger" /> : <CopyIcon size={14} className="ui-feedback" />}
    </Button>
    <span role="status" className="sr-only">{feedback[status]}</span>
  </>;
}
