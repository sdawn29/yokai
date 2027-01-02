import type { createLowlight } from 'lowlight';

export type Node = {
  type: string;
  tagName?: string;
  value?: string;
  children?: Node[];
  properties?: Record<string, unknown>;
};

const textOf = (node: Node): string => node.value ?? node.children?.map(textOf).join('') ?? '';
const slug = (text: string) => text.trim().toLowerCase().replace(/[^\p{L}\p{N}\s_-]/gu, '').replace(/\s/g, '-');
const alert = /^\[!(NOTE|TIP|IMPORTANT|WARNING|CAUTION)\][ \t]*(?:\n|$)/;

/** GitHub's extras: headings can be linked to, `> [!NOTE]` is a callout, and text runs in its own direction. */
export function rehypeExtras() {
  return (tree: Node) => {
    const slugs = new Map<string, number>();
    function walk(node: Node) {
      const tag = node.tagName;
      if (tag && /^(p|li|h[1-6])$/.test(tag)) node.properties = { ...node.properties, dir: 'auto' };
      if (tag && /^h[1-6]$/.test(tag) && !node.properties?.id) {
        const base = slug(textOf(node));
        const count = slugs.get(base) ?? 0;
        slugs.set(base, count + 1);
        if (base) node.properties = { ...node.properties, id: count ? `${base}-${count}` : base };
      }
      // A link target keeps its place in the address, so a name such as `notes.md:12` is not read as a scheme.
      const href = node.properties?.href;
      if (tag === 'a' && typeof href === 'string' && /^[^/?#:]+\.[a-z0-9]+:\d+/i.test(href)) node.properties!.href = `./${href}`;
      // A link shown as its whole address is one long word, which a table may wrap.
      if (tag === 'a' && /^(?:https?:\/\/|www\.)\S+$/i.test(textOf(node))) node.properties = { ...node.properties, className: ['reply-address'] };
      if (tag === 'li' && node.children?.some((child) => child.tagName === 'input')) {
        node.properties = { ...node.properties, className: ['task-list-item'] };
      }
      if (tag === 'blockquote') {
        const paragraph = node.children?.find((child) => child.type === 'element');
        const first = paragraph?.tagName === 'p' ? paragraph.children?.[0] : undefined;
        const kind = first?.value && alert.exec(first.value)?.[1];
        if (first && kind) {
          first.value = first.value!.replace(alert, '');
          node.properties = { ...node.properties, dataAlert: kind.toLowerCase() };
        }
      }
      node.children?.forEach(walk);
    }
    walk(tree);
  };
}

/** Colors the code of fenced blocks in a language the highlighter knows. */
export function highlightCode(tree: Node, lowlight: ReturnType<typeof createLowlight>) {
  function walk(node: Node) {
    if (node.tagName !== 'code') return node.children?.forEach(walk);
    const names = node.properties?.className;
    const language = Array.isArray(names) ? names.map(String).find((name) => name.startsWith('language-'))?.slice(9) : undefined;
    if (!language || !lowlight.registered(language)) return;
    node.children = lowlight.highlight(language, textOf(node)).children as Node[];
    node.properties = { className: ['hljs', `language-${language}`] };
  }
  walk(tree);
}
