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
    'Show an HTML page (chart, diagram, mockup or small interactive tool) inline in your reply. Use it when seeing it helps more than text. Put explanations in your reply, not in the page, and do not repeat the page there.',
    'Pass self-contained HTML, a fragment or a document, with inline <style> and <script>. Nothing loads from the network or disk: no CDN scripts, remote images or fonts, so draw icons and charts with inline SVG or canvas.',
    'Layout: it is about 720px wide, may be narrower, and its height comes from its content. Give canvases and stages a fixed height, and never size anything to 100vh, 100% of the window or innerHeight, which leaves a scrollbar. No position: fixed, no nested scrolling, no tabs or hidden sections. A page wider than that is scaled down. One taller than about 480px is cut off with a Show full page button, so put the main content in the first 480px and keep the whole page short.',
    'Links: an https link opens in the system browser only after the person confirms its address, so use one only for a real source. Any other link does nothing. A page cannot send anything back to you directly. To offer a choice, call yokai.ask(text) from a button: it puts the text in the person’s message box for them to read and send, and does not send it. Use it for follow-ups such as "Use option B", and keep the text under 2000 characters.',
    'Errors: an uncaught script error is shown to the person as a failure notice with its message, so keep scripts simple, guard every lookup of an element or data that may be missing, and check the logic before sending.',
    'Style: flat. No gradients, shadows, blur, glow or emoji. Sentence case, 14px body text, nothing under 11px, two font weights (400, 500). Corners 6 or 10px, spacing in multiples of 4px. Plain buttons, inputs and links are already styled, so write bare tags.',
    'Canvas and WebGL: set canvas { display: block; width: 100%; height: 420px } in CSS, since an inline canvas leaves a gap under it that scrolls. Size the drawing buffer from canvas.clientWidth and clientHeight times devicePixelRatio, and never write the canvas style size from window.innerWidth or innerHeight (in three.js call renderer.setSize(w, h, false)), or the page grows on every resize. Put controls in normal flow below the canvas, not beside it at 100% height.',
    'Colour: the background is the chat, so do not paint a page background (a canvas or stage may have its own). Use these CSS variables so it follows light and dark themes, never hard-coded text colours:',
    '--foreground, --muted-foreground, --muted, --card, --border, --primary, --primary-foreground, --accent, --positive, --destructive. Colour means state or category, so use few hues.',
    'Behaviour: round every number that reaches the screen, check input before acting on it and show an inline error beside the field, and set text from user or file content with textContent, never innerHTML.',
    'Copy: no ellipses in labels or status text, verb-first button labels, no exclamation marks.'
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
