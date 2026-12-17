import { renderToHtml } from '@pierre/words';
import { fromHtml } from 'hast-util-from-html';
import { defaultSchema, sanitize } from 'hast-util-sanitize';
import type { Schema } from 'hast-util-sanitize';
import { common, createLowlight } from 'lowlight';
import { highlightCode, rehypeExtras } from './hast';
import type { Node } from './hast';

type Root = Parameters<typeof sanitize>[0];

/**
 * The parser keeps these tags and attributes of raw HTML, and the sanitizer then decides which each may have. The
 * parser takes at most 4 KB of names, so only tags that need an attribute list one.
 */
const attributes: Record<string, string[]> = {
  a: ['href', 'id', 'title'], img: ['src', 'alt', 'title', 'width', 'height'], details: ['open'], ol: ['start'],
  td: ['align', 'colspan', 'rowspan'], th: ['align', 'colspan', 'rowspan'], input: ['type', 'checked', 'disabled'],
};
const allowedHtml = Object.fromEntries((defaultSchema.tagNames ?? []).map((tag) => [tag, attributes[tag] ?? []]));

/** What a reply's HTML may hold: GitHub's list. */
const schema: Schema = {
  ...defaultSchema,
  // Footnote ids are matched by their links, so they are not renamed.
  clobberPrefix: '',
};

/** The drawing elements of the parser's math, with no links, scripts or handlers. */
const mathSchema: Schema = {
  tagNames: ['svg', 'g', 'text', 'tspan', 'path', 'line', 'rect', 'circle', 'ellipse', 'polygon', 'polyline', 'title'],
  attributes: { '*': ['ariaLabel', 'd', 'fill', 'fontFamily', 'fontSize', 'fontStyle', 'fontWeight', 'height', 'points', 'preserveAspectRatio',
    'r', 'role', 'rx', 'ry', 'stroke', 'strokeLineCap', 'strokeLineJoin', 'strokeWidth', 'style', 'textAnchor', 'transform', 'viewBox',
    'width', 'x', 'x1', 'x2', 'xmlns', 'y', 'y1', 'y2', 'cx', 'cy'] },
};

const lowlight = createLowlight(common);

/** Takes the parser's math out before the sanitizer, which drops SVG, and hands back a way to put it in again. */
function holdMath(tree: Node) {
  const held: Node[] = [];
  // No reply can write this name, since raw HTML cannot set attributes of its own.
  const mark = `math-${Math.random().toString(36).slice(2)}`;
  function take(node: Node) {
    node.children = node.children?.map((child) => {
      if (child.tagName !== 'svg') { take(child); return child; }
      held.push(sanitize(child as unknown as Root, mathSchema) as unknown as Node);
      return { type: 'element', tagName: 'span', properties: { id: `${mark}-${held.length - 1}` }, children: [] };
    });
  }
  function put(node: Node) {
    node.children = node.children?.map((child) => {
      const id = child.properties?.id;
      if (typeof id === 'string' && id.startsWith(mark)) return held[Number(id.slice(mark.length + 1))]!;
      put(child);
      return child;
    });
  }
  take(tree);
  return put;
}

/**
 * Markdown to a tree that is safe to show. The order matters: raw HTML is cut down before anything of ours is added.
 */
export function parseMarkdown(markdown: string, incomplete = false): Node {
  const html = new TextDecoder().decode(renderToHtml(markdown, { allowedHtml, math: true, incomplete }));
  const parsed = fromHtml(html, { fragment: true }) as unknown as Node;
  const restoreMath = holdMath(parsed);
  const tree = sanitize(parsed as unknown as Root, schema) as unknown as Node;
  restoreMath(tree);
  rehypeExtras()(tree);
  highlightCode(tree, lowlight);
  return tree;
}
