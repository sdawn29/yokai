import type { PageError } from '@yokai/workbench-contract';
import { runAction } from '../../shortcuts';
import { useSessionPreview } from '../preview-state';
import { withPageError } from './error-attachments';
import { placeErrors } from './read-attachments';
import type { AttachmentProblem, ErrorAttachment } from './read-attachments';

function place(sessionId: string, make: (items: Parameters<typeof placeErrors>[0]) => ErrorAttachment | AttachmentProblem) {
  let refused: string | undefined;
  useSessionPreview.getState().setAttachments(sessionId, (current) => {
    const made = make(current);
    const { items, problem } = 'kind' in made ? placeErrors(current, made) : { items: current, problem: made };
    refused = problem && `${problem.title}. ${problem.text}`;
    return items;
  });
  return refused;
}

/** Puts errors in a thread's message, to be read before they are sent. Says why when they do not fit. */
export function attachErrors(sessionId: string, added: ErrorAttachment) {
  const refused = place(sessionId, () => added);
  runAction('composer.focus');
  return refused;
}

/** Adds one error to those that wait. The keyboard stays in the list, where the next one is. */
export const attachPageError = (sessionId: string, url: string, error: PageError) => place(sessionId, (items) => withPageError(items, url, error));
