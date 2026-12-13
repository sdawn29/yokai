type Node = {
  type: string;
  tagName?: string;
  value?: string;
  children?: Node[];
  properties?: Record<string, unknown>;
  position?: { start: { offset?: number } };
};

/** Wraps each word that starts at or after `from` in a span, so it fades in once when it first appears. */
export function fadeWords({ from }: { from: number }) {
  return function walk(node: Node) {
    // Code keeps its own highlighting and whitespace.
    if (!node.children || node.tagName === 'pre' || node.tagName === 'code') return;
    node.children = node.children.flatMap((child) => {
      if (child.type !== 'text') {
        walk(child);
        return [child];
      }
      let offset = child.position?.start.offset ?? from;
      return (child.value ?? '').split(/(\s+)/).filter(Boolean).map((value): Node => {
        const start = offset;
        offset += value.length;
        const text = { type: 'text', value };
        return start < from || !value.trim() ? text
          : { type: 'element', tagName: 'span', properties: { className: ['stream-word'] }, children: [text] };
      });
    });
  };
}
