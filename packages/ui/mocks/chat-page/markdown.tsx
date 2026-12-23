import { Children, isValidElement, use, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { Fragment, jsx, jsxs } from 'react/jsx-runtime';
import { toJsxRuntime } from '../../../../apps/web/node_modules/hast-util-to-jsx-runtime';
import { parseMarkdown } from '../../../../apps/web/src/features/sessions/components/markdown/parse';
import { prepareText } from '../../../../apps/web/src/features/sessions/components/markdown/prepare-text';
import { Card, CheckIcon, ChevronRightIcon, CopyButton, FileTypeIcon, IconButton, InfoIcon, TerminalIcon, TriangleAlertIcon, WrapIcon } from '../../src';
import { copy, quiet, Seamless } from '../chat-redesign/parts';
import { Diagram } from '../chat-redesign/widgets';

type CodeProps = { className?: string; children?: ReactNode };
const endings: Record<string, string> = { typescript: 'ts', bash: 'sh' };

/** The app's code card, without its connection to a terminal. */
function Block({ children }: { children?: ReactNode }) {
  const code = Children.toArray(children)[0];
  const language = (isValidElement<CodeProps>(code) ? code.props.className : undefined)?.match(/(?:^|\s)language-([^\s]+)/u)?.[1];
  const [wrap, setWrap] = useState(false);
  const seamless = use(Seamless);
  const pre = useRef<HTMLPreElement>(null);
  if (language === 'mermaid') return <Diagram />;
  const name = language ?? 'Plain text';
  const actions = <>{language === 'bash' && <IconButton label="Run in a new terminal"><TerminalIcon /></IconButton>}
    <IconButton label="Wrap lines" aria-pressed={wrap} onClick={() => setWrap(!wrap)}><WrapIcon /></IconButton><CopyButton label="Copy code" onCopy={copy} /></>;
  const wrapped = wrap ? 'whitespace-pre-wrap wrap-anywhere' : '';
  // Only a fill sets code apart. Its language and actions float over the corner while they are wanted.
  if (seamless) return <div className="group/widget relative min-w-0 text-xs">
    <pre ref={pre} tabIndex={0} aria-label={`Code, ${name}`} className={`overflow-x-auto rounded-field bg-sidebar px-4 py-3 font-mono leading-5.5 ${wrapped}`}>{children}</pre>
    <div className={`absolute end-1 top-1 flex items-center gap-1 rounded-control bg-sidebar ps-2 ${quiet}`}><span data-meta className="pe-1 text-subtle">{name}</span>{actions}</div></div>;
  return <Card icon={<FileTypeIcon path={`a.${endings[name] ?? name}`} />} title={name} actions={actions}>
    <pre ref={pre} tabIndex={0} aria-label="Code" className={`rule-t overflow-x-auto px-3 py-2 font-mono leading-5 ${wrapped}`}>{children}</pre></Card>;
}

const Link = ({ href, children }: { href?: string; children?: ReactNode }) => href?.startsWith('http') || href?.startsWith('#')
  ? <a href={href} onClick={(event) => event.preventDefault()}>{children}</a>
  : <button type="button" className="reply-file"><FileTypeIcon path={href ?? ''} />{children}</button>;

type QuoteProps = { children?: ReactNode; 'data-alert'?: string };
/** A callout is its icon and word in the tone of what it says. A plain quote keeps its line. */
function Quote({ children, 'data-alert': alert }: QuoteProps) {
  if (!use(Seamless) || !alert) return <blockquote data-alert={alert}>{children}</blockquote>;
  const careful = alert === 'warning' || alert === 'caution';
  const Icon = careful ? TriangleAlertIcon : InfoIcon;
  return <div role="note" className="flex gap-2"><span className={`flex h-lh shrink-0 items-center ${careful ? 'text-caution' : 'text-info'}`}><Icon /></span>
    <div className="callout min-w-0"><p className={`font-semibold ${careful ? 'text-caution' : 'text-info'}`}>{alert[0]!.toUpperCase() + alert.slice(1)}</p>{children}</div></div>;
}

function Task({ checked }: { checked?: boolean }) {
  if (!use(Seamless)) return <input type="checkbox" checked={checked ?? false} disabled readOnly />;
  return <span role="img" aria-label={checked ? 'Done' : 'To do'} className={`me-2 inline-grid size-4 place-items-center rounded-md align-[-3px] ${checked ? 'text-positive' : 'border border-solid border-subtle'}`}>{checked && <CheckIcon />}</span>;
}

const Summary = ({ children }: { children?: ReactNode }) => <summary>{use(Seamless) && <ChevronRightIcon size={12} className="me-2 inline-block align-[-1px] motion-safe:transition-transform" />}{children}</summary>;

const components = { a: Link, blockquote: Quote, input: Task, summary: Summary, pre: Block, table: ({ children }: { children?: ReactNode }) => <section className="reply-table" tabIndex={0} aria-label="Scrollable table"><table>{children}</table></section> };

/** The app's own parser and styles. */
export const Markdown = ({ text }: { text: string }) => <div className="markdown-reply min-w-0 wrap-anywhere">
  {toJsxRuntime(parseMarkdown(prepareText(text), false) as unknown as Parameters<typeof toJsxRuntime>[0], { Fragment, jsx, jsxs, components })}</div>;

export const sample = `# Why the tests fail

The tests fail because they share **one database file**. This is *not* a timing bug, and ~~raising the timeout~~ will not fix it. The path is set in [sample.test.ts](apps/desktop/test/sample.test.ts), and \`makeTempDir\` replaces it. See the [Node docs](https://nodejs.org/api/fs.html) for how folders are named.

## What to change

1. Add a helper that makes a folder.
2. Use it in both tests:
   - \`sample.test.ts\`
   - \`history.test.ts\`
3. Run the suite twice.

### The helper

\`\`\`ts
// Each test gets its own folder
export async function makeTempDir(prefix = 'yokai-') {
  const dir = await mkdtemp(join(tmpdir(), prefix));
  after(() => rm(dir, { recursive: true }));
  return dir;
}
\`\`\`

\`\`\`bash
pnpm --filter @yokai/desktop test
\`\`\`

### How the options compare

| Option | Extra time | Shares files |
| --- | --- | --- |
| A folder for each test | 1 s | No |
| A folder for each file | 0.2 s | Within a file |
| One test at a time | 40 s | Yes |

#### Before you start

> [!NOTE]
> CI already uses a clean folder for each job.

> [!WARNING]
> The old file stays on disk until you delete it.

> A plain quote is set apart by a line and quieter text.

## Progress

- [x] Find the shared file
- [x] Add the helper
- [ ] Move the other suites

With $n$ tests and $w$ workers, the chance that two meet is about:

$$P = 1 - \\prod_{i=1}^{w-1}\\left(1 - \\frac{i}{n}\\right)$$

---

<details><summary>Why it passed on your laptop</summary>

It runs fewer tests at once, so they rarely overlap.

</details>

Press <kbd>⌘</kbd> <kbd>J</kbd> to open a terminal. The \`shared.db\` file is safe to delete.[^1]

[^1]: No other package opens it.
`;
