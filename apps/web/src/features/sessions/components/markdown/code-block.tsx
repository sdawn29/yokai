import { use, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { Card, CopyButton, FileTypeIcon, IconButton, Notice, TerminalIcon, WrapIcon } from '@yokai/ui';
import { terminalLimits } from '@yokai/workbench-contract';
import { workbenchClient } from '../../../../platform/client';
import { ReplyContext, StreamingContext } from './context';

const shells = new Set(['bash', 'sh', 'zsh', 'shell', 'fish']);
/** Languages whose name is not also a file ending. */
const endings: Record<string, string> = {
  typescript: 'ts', javascript: 'js', python: 'py', rust: 'rs', ruby: 'rb', shell: 'sh', kotlin: 'kt', csharp: 'cs', perl: 'pl', haskell: 'hs', elixir: 'ex',
};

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

  return <Card icon={<FileTypeIcon path={language ? `code.${endings[language] ?? language}` : 'code.txt'} />} title={name} actions={<>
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
      className={`rule-t max-w-full overflow-x-auto overscroll-x-contain px-3 py-2 font-mono text-xs leading-5 ${wrap ? 'whitespace-pre-wrap wrap-anywhere' : 'whitespace-pre'}`}>{children}</pre>
    {failure && <Notice form="line" className="px-3 pb-2">{failure}</Notice>}
  </Card>;
}
