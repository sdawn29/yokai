import { use, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { CopyButton, IconButton, Notice, TerminalIcon, Widget, WrapIcon } from '@yokai/ui';
import { terminalLimits } from '@yokai/workbench-contract';
import { workbenchClient } from '../../../../platform/client';
import { ReplyContext, StreamingContext } from './context';

const shells = new Set(['bash', 'sh', 'zsh', 'shell', 'fish']);

/** Control characters, and marks that reorder text, could make what runs differ from what is shown. */
const hidden = /(?![\n\t])[\p{Cc}‪-‮⁦-⁩]/u;
export function runnable(code: string) {
  const command = code.replace(/\n+$/, '').replace(/^\$ /gm, '');
  return command && command.length < terminalLimits.input && !hidden.test(command)
    ? command : undefined;
}

/** Only a fill sets code apart. It is a tint, so it also shows on a card. */
export const codeBox = 'max-w-full overflow-x-auto overscroll-x-contain rounded-field bg-ink/3 px-4 py-3 font-mono text-xs leading-5.5';

export function CodeBlock({ language, children }: { language?: string; children: ReactNode }) {
  const pre = useRef<HTMLPreElement>(null);
  const [wrap, setWrap] = useState(false);
  const [failure, setFailure] = useState<string>();
  const run = use(ReplyContext)?.run;
  const streaming = use(StreamingContext);
  const name = language ?? 'Plain text';
  const canRun = run && !streaming && language && shells.has(language);

  return <Widget actions={<>
    <span className="px-1 text-caption text-subtle">{name}</span>
    {canRun && <IconButton label="Run in a new terminal" onClick={() => {
      const command = runnable(pre.current?.textContent ?? '');
      setFailure(undefined);
      if (!command) setFailure('This block is too long, or holds hidden characters, to run.');
      else void run(command).catch((error: unknown) => setFailure(error instanceof Error ? error.message : 'Could not run this.'));
    }}><TerminalIcon size={16} /></IconButton>}
    <IconButton label="Wrap lines" aria-pressed={wrap} onClick={() => setWrap(!wrap)}><WrapIcon size={16} /></IconButton>
    <CopyButton label="Copy code" onCopy={() => workbenchClient.agents.copyReplyCode(pre.current?.textContent ?? '')} />
  </>}>
    <pre ref={pre} tabIndex={0} aria-label={`${name} code block`}
      className={`${codeBox} ${wrap ? 'whitespace-pre-wrap wrap-anywhere' : 'whitespace-pre'}`}>{children}</pre>
    {failure && <Notice form="line" className="pt-1">{failure}</Notice>}
  </Widget>;
}
