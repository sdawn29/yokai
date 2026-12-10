import { Children, isValidElement, memo, useEffect, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import Markdown from 'react-markdown';
import type { Components } from 'react-markdown';
import remarkGfm from 'remark-gfm';
import rehypeHighlight from 'rehype-highlight';
import { Button } from '@yokai/ui';
import { workbenchClient } from '../../../platform/client';

function CodeBlock({ children }: { children: ReactNode }) {
  const pre = useRef<HTMLPreElement>(null);
  const [status, setStatus] = useState<'idle' | 'copied' | 'failed'>('idle');
  const code = Children.toArray(children)[0];
  const language = isValidElement<{ className?: string }>(code)
    ? code.props.className?.match(/(?:^|\s)language-([^\s]+)/u)?.[1] : undefined;

  useEffect(() => {
    if (status === 'idle') return;
    const timeout = setTimeout(() => setStatus('idle'), 2000);
    return () => clearTimeout(timeout);
  }, [status]);

  return <div className="ui-overlay-surface min-w-0 overflow-hidden rounded-field">
    <div className="rule-b flex min-w-0 items-center justify-between gap-2 bg-white/4 px-3 py-1.5">
      <span className="min-w-0 truncate text-xs font-medium text-muted">{language ?? 'Plain text'}</span>
      <Button type="button" className="shrink-0 text-xs text-muted" aria-label="Copy code" onClick={async () => {
        try {
          await workbenchClient.agents.copyReplyCode(pre.current?.textContent ?? '');
          setStatus('copied');
        } catch {
          setStatus('failed');
        }
      }}>{status === 'copied' ? 'Copied' : status === 'failed' ? 'Retry copy' : 'Copy'}</Button>
      <span className="sr-only" role="status">{status === 'copied' ? 'Code copied.' : status === 'failed' ? 'Could not copy code.' : ''}</span>
    </div>
    <pre ref={pre} tabIndex={0} aria-label={`${language ?? 'Plain text'} code block`}
      className="max-w-full overflow-x-auto overscroll-x-contain px-3 py-2.5 font-mono text-[13px] leading-6 whitespace-pre">{children}</pre>
  </div>;
}

function ReplyLink({ href, id, children }: { href?: string; id?: string; children?: ReactNode }) {
  const [failed, setFailed] = useState(false);
  const url = href && URL.parse(href);
  if (href?.startsWith('#')) return <a id={id} href={href} onClick={(event) => {
    event.preventDefault();
    const fragment = href.slice(1);
    if (fragment) event.currentTarget.closest('.markdown-reply')?.querySelector('#' + CSS.escape(fragment))?.scrollIntoView({ block: 'nearest' });
  }}>{children}</a>;
  if (!url || (url.protocol !== 'http:' && url.protocol !== 'https:') || url.username || url.password) return <span>{children}</span>;
  return <>
    <a href={url.href} onClick={(event) => {
      event.preventDefault();
      void workbenchClient.agents.openReplyLink(url.href).then(() => setFailed(false), () => setFailed(true));
    }}>{children}</a>
    {failed && <span role="status" className="ms-1 text-xs text-muted">Could not open link.</span>}
  </>;
}

const components: Components = {
  a: ReplyLink,
  pre: ({ children }) => <CodeBlock>{children}</CodeBlock>,
  img: ({ alt }) => alt ? <span>{alt}</span> : null,
  table: ({ children }) => <section className="overflow-x-auto" tabIndex={0} aria-label="Scrollable table"><table>{children}</table></section>,
};

export const MarkdownReply = memo(function MarkdownReply({ text }: { text: string }) {
  return <div className="markdown-reply min-w-0 wrap-anywhere">
    <Markdown skipHtml remarkPlugins={[remarkGfm]} rehypePlugins={[rehypeHighlight]} components={components}>{text}</Markdown>
  </div>;
});
