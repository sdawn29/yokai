import { Children, isValidElement, memo, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import Markdown from 'react-markdown';
import type { Components } from 'react-markdown';
import remarkGfm from 'remark-gfm';
import rehypeHighlight from 'rehype-highlight';
import { CopyButton } from '@yokai/ui';
import { workbenchClient } from '../../../platform/client';
import { fadeWords } from './fade-words';
import { useStreamedText } from './streamed-text';

function CodeBlock({ children }: { children: ReactNode }) {
  const pre = useRef<HTMLPreElement>(null);
  const code = Children.toArray(children)[0];
  const language = isValidElement<{ className?: string }>(code)
    ? code.props.className?.match(/(?:^|\s)language-([^\s]+)/u)?.[1] : undefined;

  return <div className="ui-overlay-surface min-w-0 overflow-hidden rounded-field">
    <div className="rule-b flex min-w-0 items-center justify-between gap-2 bg-white/4 py-1 ps-3 pe-1.5">
      <span className="min-w-0 truncate text-xs font-medium text-muted">{language ?? 'Plain text'}</span>
      <CopyButton label="Copy code" onCopy={() => workbenchClient.agents.copyReplyCode(pre.current?.textContent ?? '')} />
    </div>
    <pre ref={pre} tabIndex={0} aria-label={`${language ?? 'Plain text'} code block`}
      className="max-w-full overflow-x-auto overscroll-x-contain px-3 py-2.5 font-mono text-xs leading-4.5 whitespace-pre">{children}</pre>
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

export const MarkdownReply = memo(function MarkdownReply({ text, streaming = false }: { text: string; streaming?: boolean }) {
  const { visible, from } = useStreamedText(text, streaming);
  if (!visible) return null;
  return <div className="markdown-reply min-w-0 wrap-anywhere">
    <Markdown skipHtml remarkPlugins={[remarkGfm]}
      rehypePlugins={from === undefined ? [rehypeHighlight] : [rehypeHighlight, [fadeWords, { from }]]}
      components={components}>{visible}</Markdown>
  </div>;
});
