import { useMemo } from 'react';
import { diffLines, textLines } from '@yokai/workbench-contract';
import { Chevron, FileTypeIcon } from '@yokai/ui';
import { useLayout } from '../../../app/layout-state';
import { usePreferences } from '../../../app/preferences';
import { useNow } from '../use-now';
import { UserMessage } from './conversation-bubbles';
import { MarkdownReply } from './markdown/markdown-reply';
import { reveal, SentAt } from './message-actions';
import { DiffTable, contextSections, diffSyntax } from './tool-diff';
import { logCard } from './tool-row';

const before = 'const total = subtotal(cart);\n';
const after = 'const total = subtotal(cart) - discount(cart, code);\n';
const reply = `The cart now takes one code per order. An expired code leaves the total as it was.

\`\`\`ts
export function discount(cart: Cart, code?: Code) {
  return code?.active ? cart.subtotal * code.rate : 0;
}
\`\`\``;
const zoom = { small: 0.92, default: 1, large: 1.12 };
/** Shares of the card, as the widths themselves are wider than it. */
const widths = { standard: '72%', wide: '86%', full: '100%' };
const none: ReadonlySet<string> = new Set();

/** A finished turn, drawn by the parts a thread uses so that it answers to every setting they do. */
export function SampleConversation() {
  const { textSize, conversationWidth, messageTimes, activity } = usePreferences();
  const view = useLayout((state) => state.diffView);
  const now = useNow();
  const lines = textLines(before);
  const next = textLines(after);
  const sections = useMemo(() => {
    const { lines: rows, changeCount } = diffLines(textLines(before), textLines(after));
    return contextSections(rows, changeCount > 0);
  }, []);
  const open = activity === 'open';
  const time = (minutes: number) => <span className={`-mx-1 ${messageTimes === 'always' ? '' : reveal}`}><SentAt at={now - minutes * 60_000} /></span>;
  return <div role="group" aria-label="Sample conversation" className="px-4 py-4">
    <div className="mx-auto grid grid-cols-[minmax(0,1fr)] gap-4 @max-lg:max-w-none!" style={{ maxWidth: widths[conversationWidth], zoom: zoom[textSize] }}>
      <UserMessage actions={time(6)}>Add discount codes to the cart total</UserMessage>
      <div className="group/message grid min-w-0 grid-cols-[minmax(0,1fr)] gap-3 text-ui">
        <div className="-mx-2 min-w-0 text-xs">
          <span className="flex min-h-7.5 items-center gap-2 px-2 py-1 text-muted">Edited 1 file, ran 1 command<Chevron open={open} /></span>
          {open && <div className={logCard}>
            <span className="rule-b flex min-h-9 items-center gap-2 px-3 py-1"><FileTypeIcon path="cart.ts" /><span className="font-mono">src/cart.ts</span></span>
            <div className="overflow-x-auto py-1"><DiffTable view={view} sections={sections} expanded={none} toggle={() => undefined} activeChange={-1} syntax={diffSyntax('cart.ts', lines, next)} /></div>
          </div>}
        </div>
        <MarkdownReply text={reply} />
        <span className="flex min-h-control items-center">{time(5)}</span>
      </div>
    </div>
  </div>;
}
