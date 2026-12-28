// Links to files in the chat. A sets them like the files you mention, B as a tinted chip. Both show the line.
import { Children, isValidElement, useEffect, useState } from 'react';
import type { ReactNode } from 'react';
import { createRoot } from 'react-dom/client';
import { Fragment, jsx, jsxs } from 'react/jsx-runtime';
import { toJsxRuntime } from '../../../../apps/web/node_modules/hast-util-to-jsx-runtime';
import { fileTarget } from '../../../../apps/web/src/features/sessions/components/markdown/links';
import { parseMarkdown } from '../../../../apps/web/src/features/sessions/components/markdown/parse';
import { prepareText } from '../../../../apps/web/src/features/sessions/components/markdown/prepare-text';
import { FileMention, FileTypeIcon, Segments, Tooltip } from '../../src';
import { PlainButton } from '../../src/button/plain-button';
import './style.css';

const designs = [{ value: 'a', label: 'A · Mention' }, { value: 'b', label: 'B · Chip' }, { value: 'today', label: 'Today' }] as const;
const states = [{ value: 'normal', label: 'Normal' }, { value: 'many', label: 'Many files' }, { value: 'long', label: 'Long names' }] as const;
const themes = [{ value: 'dark', label: 'Dark' }, { value: 'light', label: 'Light' }] as const;
type Design = (typeof designs)[number]['value'];
type State = (typeof states)[number]['value'];

const replies: Record<State, string> = {
  normal: `The total is wrong because the discount is applied twice: once in [cart.ts](src/checkout/cart.ts:42) and again in [totals.ts](src/checkout/totals.ts:118). The [Stripe docs](https://docs.stripe.com) expect it once, before tax.

I removed the second one and kept \`applyDiscount\` as the only place that changes a price. [The checkout page](src/pages/checkout.tsx:67) needed no change.

- [\`totals.ts\`](src/checkout/totals.ts:118) no longer reads the code
- [cart.test.ts](test/cart.test.ts) covers a code with tax
- [README.md](README.md) says where discounts belong`,
  many: `These files read the discount code:

| File | What it does |
| --- | --- |
| [cart.ts](src/checkout/cart.ts:42) | Applies it |
| [totals.ts](src/checkout/totals.ts:118) | Applied it again |
| [checkout.tsx](src/pages/checkout.tsx:67) | Shows it |
| [codes.json](src/data/codes.json) | Lists the codes |
| [cart.css](src/checkout/cart.css:12) | Styles the field |

The change touches [cart.ts](src/checkout/cart.ts:42), [totals.ts](src/checkout/totals.ts:118), [checkout.tsx](src/pages/checkout.tsx:67), [codes.json](src/data/codes.json) and [cart.css](src/checkout/cart.css:12), in that order.`,
  long: `The label can be a whole path, such as [src/checkout/discounts/providers/seasonal/apply-seasonal-discount-to-cart.integration.test.ts](src/checkout/discounts/providers/seasonal/apply-seasonal-discount-to-cart.integration.test.ts:1204), and it wraps with the text around it.

It can already name the line, as in [cart.ts:42](src/checkout/cart.ts:42), which is not said twice.`,
};

const textOf = (node: ReactNode): string => Children.toArray(node).map((child) =>
  isValidElement<{ children?: ReactNode }>(child) ? textOf(child.props.children) : String(child)).join('');

function FileLink({ href, design, children }: { href: string; design: Design; children?: ReactNode }) {
  const file = fileTarget(href);
  if (!file) return <span>{children}</span>;
  const hint = file.line ? `${file.path}, line ${file.line}` : file.path;
  if (design === 'today') return <PlainButton className="reply-file" title={hint}><FileTypeIcon path={file.path} />{children}</PlainButton>;
  // A line only follows the file's own name. A label in other words, or one that gives the line, stays as written.
  const label = textOf(children);
  const line = file.line && label.endsWith(file.path.split('/').at(-1)!) ? file.line : undefined;
  return <Tooltip text={hint}><PlainButton className="file-link" data-design={design}>
    <FileTypeIcon path={file.path} />{children}{line && <span className="file-line">:{line}</span>}
  </PlainButton></Tooltip>;
}

function Reply({ text, design }: { text: string; design: Design }) {
  const components = {
    a: ({ href = '', children }: { href?: string; children?: ReactNode }) => href.startsWith('http')
      ? <a href={href} onClick={(event) => event.preventDefault()}>{children}</a>
      : <FileLink href={href} design={design}>{children}</FileLink>,
    table: ({ children }: { children?: ReactNode }) => <section className="reply-table" tabIndex={0} aria-label="Scrollable table"><table>{children}</table></section>,
  };
  return <div className="markdown-reply min-w-0 wrap-anywhere">
    {toJsxRuntime(parseMarkdown(prepareText(text), false) as unknown as Parameters<typeof toJsxRuntime>[0], { Fragment, jsx, jsxs, components })}
  </div>;
}

function App() {
  const [design, setDesign] = useState<Design>('a');
  const [state, setState] = useState<State>('normal');
  const [theme, setTheme] = useState<'dark' | 'light'>('dark');
  useEffect(() => { document.documentElement.dataset.theme = theme; }, [theme]);
  return <main className="grid h-dvh grid-rows-[auto_minmax(0,1fr)] bg-canvas text-ink">
    <header className="rule-b flex flex-wrap items-center gap-2 px-4 py-2">
      <h1 className="m-0 me-auto text-ui font-semibold">File links</h1>
      <Segments label="Design" value={design} options={designs} onChange={setDesign} />
      <Segments label="State" value={state} options={states} onChange={setState} />
      <Segments label="Theme" value={theme} options={themes} onChange={setTheme} />
    </header>
    <div className="min-h-0 overflow-auto p-4">
      <div className="mx-auto flex max-w-188 flex-col gap-8">
        <div className="ms-auto w-fit max-w-4/5 rounded-surface bg-raised px-3 py-2 text-chat">
          Why is the total wrong in <span className="ui-mention"><FileMention path="src/checkout/cart.ts" name="cart.ts" /></span> when a code is used?
        </div>
        <Reply text={replies[state]} design={design} />
      </div>
    </div>
  </main>;
}
createRoot(document.getElementById('root')!).render(<App />);
