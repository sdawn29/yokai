import type { PrintedText } from '../../terminal';
import { runAction } from '../../shortcuts';
import { fieldEnd } from '../components/composer-lines';
import { useSessionPreview } from '../preview-state';
import { outputAttachment, withWords } from './output-attachments';
import { placeOutput } from './read-attachments';

/** Puts terminal output in a thread's message box, after what is there, and moves the keyboard to its end. Sending is left to the person. Says why when it does not fit. */
export function attachOutput(sessionId: string, printed: PrintedText, words?: string): string | undefined {
  const { attachments, drafts, setAttachments, setDraft } = useSessionPreview.getState();
  const added = outputAttachment(printed);
  const { problem } = placeOutput(attachments[sessionId] ?? [], added);
  if (problem) return `${problem.title}. ${problem.text}`;
  setAttachments(sessionId, (items) => placeOutput(items, added).items);
  if (words) setDraft(sessionId, withWords(drafts[sessionId] ?? '', words));
  runAction('composer.focus');
  // Once the words are in the field.
  requestAnimationFrame(() => {
    const field = document.activeElement;
    if (field instanceof HTMLElement && field.matches('.composer-field')) fieldEnd(field);
  });
  return undefined;
}
