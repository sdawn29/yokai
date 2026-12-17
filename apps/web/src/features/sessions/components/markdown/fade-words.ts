import type { Node } from './hast';

/** Code keeps its own highlighting and whitespace, and math is drawn, not written. */
const whole = new Set(['pre', 'code', 'svg']);

/** How many characters of prose a tree shows. */
export function proseLength(node: Node): number {
  if (whole.has(node.tagName ?? '')) return 0;
  return node.type === 'text' ? node.value!.length : node.children?.reduce((total, child) => total + proseLength(child), 0) ?? 0;
}

/** Wraps each word after the first `skip` characters of prose in a span, so it fades in once when it first appears. */
export function fadeWords(tree: Node, skip: number) {
  let offset = 0;
  function walk(node: Node) {
    if (!node.children || whole.has(node.tagName ?? '')) return;
    node.children = node.children.flatMap((child) => {
      if (child.type !== 'text') {
        walk(child);
        return [child];
      }
      return (child.value ?? '').split(/(\s+)/).filter(Boolean).map((value): Node => {
        const start = offset;
        offset += value.length;
        const text = { type: 'text', value };
        return start < skip || !value.trim() ? text
          : { type: 'element', tagName: 'span', properties: { className: ['stream-word'] }, children: [text] };
      });
    });
  }
  walk(tree);
}
