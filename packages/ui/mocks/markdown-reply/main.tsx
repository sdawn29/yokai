import { Children, isValidElement, useState } from 'react';
import type { ReactNode } from 'react';
import { createRoot } from 'react-dom/client';
import Markdown from '../../../../apps/web/node_modules/react-markdown';
import remarkGfm from '../../../../apps/web/node_modules/remark-gfm';
import rehypeHighlight from '../../../../apps/web/node_modules/rehype-highlight';
import { CopyButton, SegmentedControl, SegmentedControlItem } from '../../src';
import './style.css';

const reply = `I traced the cut-off reply to a single cap in the contract. The fix is small, but it has **two side effects** worth knowing about.

## What caused it

Each turn had a budget of \`8192\` characters in \`packages/workbench-contract/src/agents.ts\`. Anything past it was dropped, including text written between tool calls. See the [design notes](https://example.com) for how turns are stored.

### Where the budget is spent

1. The agent streams a chunk.
2. Yokai subtracts its length from what is left:
   - text before a tool call counts
   - text after it counts too
3. At zero, later chunks are ignored.

\`\`\`ts
let remaining: number = agentLimits.response;
// The rest of the chunk is lost
const text = chunk.slice(0, remaining);
remaining -= text.length;
\`\`\`

## Options

| Option | Cap | Risk |
| --- | --- | --- |
| Keep | 8,192 | Long tasks get cut |
| Raise | 131,072 | Rare cut-offs |
| Backstop | 4,000,000 | Slower streaming |

> Replies that were already cut stay cut. Yokai never saved the missing text.

---

### Next steps

- [x] Raise the cap
- [ ] Rebuild on the other PC
- [ ] Try a very long reply
`;

function CodeBlock({ children }: { children: ReactNode }) {
  const code = Children.toArray(children)[0];
  const language = isValidElement<{ className?: string }>(code) ? code.props.className?.match(/language-(\S+)/u)?.[1] : undefined;
  return <div className="cb ui-overlay-surface min-w-0 overflow-hidden rounded-field">
    <div className="cb-head rule-b flex min-w-0 items-center justify-between gap-2 bg-ink/4 py-1 ps-3 pe-1.5">
      <span className="min-w-0 truncate text-xs font-medium text-muted">{language ?? 'Plain text'}</span>
      <CopyButton label="Copy code" onCopy={async () => {}} />
    </div>
    <pre tabIndex={0} className="max-w-full overflow-x-auto px-3 py-2.5 font-mono text-xs leading-5 whitespace-pre">{children}</pre>
  </div>;
}

const styles = [
  { id: 'today', name: 'Today', note: 'All headings look alike. Code, inline code and the table header each use a different fill.' },
  { id: 'document', name: 'A · Document', note: 'Two clear heading levels with more room above. Tables in a hairline group, quieter inline code, flat code blocks.' },
  { id: 'flat', name: 'B · Flat rules', note: 'Sections split by 1px rules. Code and tables run the full column with no rounded boxes; section labels are small and muted.' },
  { id: 'reading', name: 'C · Reading', note: 'Larger text (15/24) and headings, wider gaps. Easiest to read, shows the least. Departs from the 14px type scale.' },
] as const;

function Reply({ variant }: { variant: (typeof styles)[number] }) {
  return <section aria-label={variant.name} className="min-w-0">
    <header className="rule-b mb-4 pb-2">
      <h1 className="m-0 text-ui font-semibold">{variant.name}</h1>
      <p className="m-0 text-xs text-subtle">{variant.note}</p>
    </header>
    <div className="mb-6 ms-auto w-fit max-w-4/5 rounded-[18px] bg-raised px-3 py-2 text-ui">Why was my reply cut off?</div>
    <div className={`markdown-reply v-${variant.id} min-w-0 wrap-anywhere`}>
      <Markdown remarkPlugins={[remarkGfm]} rehypePlugins={[rehypeHighlight]} components={{
        pre: ({ children }) => <CodeBlock>{children}</CodeBlock>,
        table: ({ children }) => <section className="table-wrap overflow-x-auto" tabIndex={0} aria-label="Scrollable table"><table>{children}</table></section>,
        a: ({ href, children }) => <a href={href} onClick={(event) => event.preventDefault()}>{children}</a>,
      }}>{reply}</Markdown>
    </div>
  </section>;
}

function App() {
  const [view, setView] = useState('document');
  const shown = styles.filter(({ id }) => view === 'compare' || view === id);
  return <main className="min-h-screen bg-canvas text-ink">
    <div className="rule-b sticky top-0 z-10 flex flex-wrap items-center gap-2 bg-sidebar px-4 py-2">
      <span className="text-ui font-semibold">Reply styles</span>
      <SegmentedControl aria-label="Style" value={view} onValueChange={(value) => setView(String(value))} className="inline-flex flex-wrap gap-0.5">
        {[...styles, { id: 'compare', name: 'Compare all' }].map(({ id, name }) => <SegmentedControlItem key={id} value={id}
          className="ui-control h-7 rounded-md px-2 text-xs text-subtle hover:text-ink aria-checked:bg-selected aria-checked:text-ink">{name}</SegmentedControlItem>)}
      </SegmentedControl>
    </div>
    <div className={view === 'compare' ? 'grid grid-flow-col auto-cols-[minmax(22rem,1fr)] gap-8 overflow-x-auto p-6' : 'mx-auto max-w-188 p-6'}>
      {shown.map((variant) => <Reply key={variant.id} variant={variant} />)}
    </div>
  </main>;
}

createRoot(document.getElementById('root')!).render(<App />);
