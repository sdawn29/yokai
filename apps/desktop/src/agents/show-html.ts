import { z } from 'zod';
import { visualLimits } from '@yokai/workbench-contract';
import type { TurnContext } from './adapter';
import type { ToolDefinition } from './agent-tools';

/**
 * Yokai's own tool, offered to every agent: it draws a page in the reply. It asks for no approval, since it touches
 * nothing but the thread, and the page runs in a sandboxed frame with no network.
 */
export const showHtml: ToolDefinition = {
  name: 'show_html',
  description: [
    'Show an HTML page (chart, diagram, mockup or small interactive tool) inline in your reply. Use it when seeing it helps more than text.',
    'Pass self-contained HTML, a fragment or a document, with inline <style> and <script>. Nothing loads from the network or disk: no CDN scripts, remote images or fonts.',
    'The background is the chat, so do not paint a page background. Use these CSS variables so it follows the theme:',
    '--foreground, --muted-foreground, --muted, --card, --border, --primary, --primary-foreground, --accent, --positive, --destructive.',
    'It is about 720px wide, may be narrower, and grows to fit up to 720px tall. Do not repeat the page in your reply.',
  ].join(' '),
  schema: {
    type: 'object', additionalProperties: false, required: ['title', 'html'],
    properties: {
      title: { type: 'string', minLength: 1, maxLength: visualLimits.title },
      html: { type: 'string', minLength: 1, maxLength: visualLimits.html },
    },
  },
};

const input = z.strictObject({ title: z.string().trim().min(1).max(visualLimits.title), html: z.string().min(1).max(visualLimits.html) });

export function callShowHtml(args: unknown, context: TurnContext) {
  const page = input.safeParse(args);
  if (!page.success) return { error: `Pass a title and html of at most ${visualLimits.html} characters.` };
  if (!context.emitVisual?.(page.data)) return { error: 'This reply cannot show another page.' };
  return { text: 'Shown to the person in the chat.' };
}
