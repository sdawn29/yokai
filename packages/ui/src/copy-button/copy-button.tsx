import { useEffect, useState } from 'react';
import { IconButton } from '../icon-button/icon-button';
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
    <IconButton label={label} hint={feedback[status] || label} data-status={status} className={className}
      onClick={async () => {
        try {
          await onCopy();
          setStatus('copied');
        } catch {
          setStatus('failed');
        }
      }}>
      {status === 'copied' ? <CheckIcon size={16} className="ui-feedback text-positive" />
        : status === 'failed' ? <TriangleAlertIcon size={16} className="ui-feedback text-danger" /> : <CopyIcon size={16} className="ui-feedback" />}
    </IconButton>
    <span role="status" className="sr-only">{feedback[status]}</span>
  </>;
}
