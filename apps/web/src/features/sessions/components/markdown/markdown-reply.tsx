import { Children, isValidElement, memo, use, useState } from 'react';
import type { ReactElement, ReactNode } from 'react';
import { toJsxRuntime } from 'hast-util-to-jsx-runtime';
import type { Components } from 'hast-util-to-jsx-runtime';
import { Fragment, jsx, jsxs } from 'react/jsx-runtime';
import { FileTypeIcon } from '@yokai/ui';
import { workbenchClient } from '../../../../platform/client';
import { useStreamedText } from '../streamed-text';
import { splitBlocks } from './blocks';
import { CodeBlock } from './code-block';
import { ReplyContext, StreamingContext } from './context';
import { Diagram } from './diagram';
import { fadeWords, proseLength } from './fade-words';
import { ReplyImage } from './images';
import { fileTarget } from './links';
import { prepareText } from './prepare-text';
import { parseMarkdown } from './parse';

function ReplyLink({ href, id, children }: { href?: string; id?: string; children?: ReactNode }) {
  const [failed, setFailed] = useState(false);
  const openFile = use(ReplyContext)?.openFile;
  if (href?.startsWith('#')) return <a id={id} href={href} onClick={(event) => {
    event.preventDefault();
    const fragment = href.slice(1);
    const reply = event.currentTarget.closest('.markdown-reply');
    if (fragment) (reply?.querySelector('#' + CSS.escape(fragment)) ?? reply?.querySelector('#user-content-' + CSS.escape(fragment)))
      ?.scrollIntoView({ block: 'nearest' });
  }}>{children}</a>;
  const url = href ? URL.parse(href) : null;
  if (url && (url.protocol === 'http:' || url.protocol === 'https:') && !url.username && !url.password) return <>
    <a href={url.href} onClick={(event) => {
      event.preventDefault();
      void workbenchClient.agents.openReplyLink(url.href).then(() => setFailed(false), () => setFailed(true));
    }}>{children}</a>
    {failed && <span role="status" className="ms-1 text-xs text-muted">Could not open link.</span>}
  </>;
  const file = href && openFile ? fileTarget(href) : undefined;
  if (!file) return <span>{children}</span>;
  return <button type="button" className="reply-file" title={file.line ? `${file.path}, line ${file.line}` : file.path}
    onClick={() => openFile!(file.path, file.line)}>
    <FileTypeIcon path={file.path} />{children}
  </button>;
}

type CodeProps = { className?: string; children?: ReactNode };

/** A fenced block: a diagram or code. */
function Block({ children }: { children?: ReactNode }) {
  const code = Children.toArray(children)[0];
  const props = isValidElement<CodeProps>(code) ? code.props : {};
  const language = props.className?.match(/(?:^|\s)language-([^\s]+)/u)?.[1];
  if (language === 'mermaid') return <Diagram source={String(props.children ?? '').replace(/\n$/, '')}>{children}</Diagram>;
  return <CodeBlock language={language}>{children}</CodeBlock>;
}

const components: Partial<Components> = {
  a: ReplyLink,
  pre: Block,
  img: ({ src, alt }) => <ReplyImage src={typeof src === 'string' ? src : undefined} alt={alt} />,
  table: ({ children }) => <section className="reply-table" tabIndex={0} aria-label="Scrollable table"><table>{children}</table></section>,
};

function render(text: string, from?: number): ReactElement {
  // A block still arriving has its unfinished syntax closed for it.
  const tree = parseMarkdown(text, from !== undefined);
  if (from !== undefined) fadeWords(tree, from && proseLength(parseMarkdown(text.slice(0, from), true)));
  return toJsxRuntime(tree as unknown as Parameters<typeof toJsxRuntime>[0], { Fragment, jsx, jsxs, components }) ?? <></>;
}

/** Parsing is most of the cost, so a settled block is kept for the next time it is shown, such as after a thread switch. */
const parsed = new Map<string, ReactElement>();
let parsedLength = 0;

function settled(text: string) {
  let element = parsed.get(text);
  if (element) parsed.delete(text);
  else {
    element = render(text);
    parsedLength += text.length;
  }
  parsed.set(text, element);
  for (const key of parsed.keys()) {
    if (parsedLength <= 512 * 1024 || key === text) break;
    parsed.delete(key);
    parsedLength -= key.length;
  }
  return element;
}

const Part = memo(function Part({ text, from }: { text: string; from?: number }) {
  return from === undefined ? settled(text) : render(text, from);
});

export const MarkdownReply = memo(function MarkdownReply({ text, streaming = false }: { text: string; streaming?: boolean }) {
  const { visible, from } = useStreamedText(text, streaming);
  if (!visible) return null;
  const blocks = splitBlocks(prepareText(visible));
  return <div className="markdown-reply min-w-0 wrap-anywhere">
    <StreamingContext value={streaming}>
      {blocks.map((block, index) => <Part key={index} text={block.text}
        // Only words that have just arrived fade, and they are only ever in the last block.
        from={from !== undefined && index === blocks.length - 1 ? Math.max(0, from - block.offset) : undefined} />)}
    </StreamingContext>
  </div>;
});
