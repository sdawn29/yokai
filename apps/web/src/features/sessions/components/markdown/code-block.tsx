import { use, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { CopyButton } from '@yokai/ui';
import { terminalLimits } from '@yokai/workbench-contract';
import { workbenchClient } from '../../../../platform/client';
import { ReplyContext, StreamingContext } from './context';

const shells = new Set(['bash', 'sh', 'zsh', 'shell', 'fish']);
const action = 'h-6 min-h-6! shrink-0 rounded-control px-1.5 text-xs text-subtle hover:bg-raised hover:text-ink';

/** Control characters, and marks that reorder text, could make what runs differ from what is shown. */
const hidden = /(?![\n\t])[\p{Cc}‪-‮⁦-⁩]/u;
export function runnable(code: string) {
  const command = code.replace(/\n+$/, '').replace(/^\$ /gm, '');
  return command && command.length < terminalLimits.input && !hidden.test(command)
    ? command : undefined;
}

export function CodeBlock({ language, children }: { language?: string; children: ReactNode }) {
  const pre = useRef<HTMLPreElement>(null);
  const [wrap, setWrap] = useState(false);
  const [failure, setFailure] = useState<string>();
  const run = use(ReplyContext)?.run;
  const streaming = use(StreamingContext);
  const name = language ?? 'Plain text';
  const canRun = run && !streaming && language && shells.has(language);

  return <div className="min-w-0 overflow-hidden rounded-field border border-solid border-line bg-inset">
    <div className="flex min-w-0 items-center justify-between gap-2 pt-1 ps-3 pe-1.5">
      <span className="min-w-0 truncate text-xs text-subtle">{name}</span>
      <span className="flex shrink-0 items-center gap-1">
        {canRun && <button type="button" className={action} title="Run in a new terminal" onClick={() => {
          const command = runnable(pre.current?.textContent ?? '');
          setFailure(undefined);
          if (!command) setFailure('This block is too long, or holds hidden characters, to run.');
          else void run(command).catch((error: unknown) => setFailure(error instanceof Error ? error.message : 'Could not run this.'));
        }}>Run</button>}
        <button type="button" className={action} aria-pressed={wrap} onClick={() => setWrap(!wrap)}>Wrap</button>
        <CopyButton label="Copy code" onCopy={() => workbenchClient.agents.copyReplyCode(pre.current?.textContent ?? '')} />
      </span>
    </div>
    <pre ref={pre} tabIndex={0} aria-label={`${name} code block`}
      className={`max-w-full overflow-x-auto overscroll-x-contain px-3 py-2.5 font-mono text-xs leading-5 ${wrap ? 'whitespace-pre-wrap wrap-anywhere' : 'whitespace-pre'}`}>{children}</pre>
    {failure && <p role="alert" className="px-3 pb-2 text-xs text-muted">{failure}</p>}
  </div>;
}
