import { attachmentBytes, attachmentLimits, imageTypes } from '@yokai/workbench-contract';
import type { AgentAttachment } from '@yokai/workbench-contract';

export interface AttachmentProblem { title: string; text: string }
export type ErrorAttachment = Extract<AgentAttachment, { kind: 'text' }> & Required<Pick<Extract<AgentAttachment, { kind: 'text' }>, 'errors'>>;
export type OutputAttachment = Extract<AgentAttachment, { kind: 'text' }> & Required<Pick<Extract<AgentAttachment, { kind: 'text' }>, 'terminal'>>;
type Image = Extract<AgentAttachment, { kind: 'image' }>;

const textNames = /\.(txt|md|mdx|json|jsonl|ya?ml|toml|ini|csv|log|diff|patch|[cm]?[jt]sx?|css|scss|html|xml|svg|py|rb|go|rs|java|kt|swift|c|h|cpp|hpp|sh|zsh|sql)$/i;
const megabytes = (bytes: number) => `${Math.round(bytes / 1024 / 1024 * 10) / 10} MB`;
/** The longest side of an image that had to be redrawn, and of a thumbnail. */
const redrawn = 2000;
const small = 160;

function draw(image: ImageBitmap, edge: number, quality: number) {
  const scale = Math.min(1, edge / Math.max(image.width, image.height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(image.width * scale));
  canvas.height = Math.max(1, Math.round(image.height * scale));
  const context = canvas.getContext('2d')!;
  // JPEG has no transparency.
  context.fillStyle = 'white';
  context.fillRect(0, 0, canvas.width, canvas.height);
  context.drawImage(image, 0, 0, canvas.width, canvas.height);
  return canvas.toDataURL('image/jpeg', quality);
}

const base64 = (file: File) => new Promise<string>((resolve, reject) => {
  const reader = new FileReader();
  reader.onload = () => resolve(String(reader.result).split(',')[1] ?? '');
  reader.onerror = () => reject(reader.error);
  reader.readAsDataURL(file);
});

async function read(file: File): Promise<AgentAttachment | AttachmentProblem> {
  const refused = (title: string, text: string) => ({ title: `${file.name} ${title}`, text });
  const type = imageTypes.find((item) => item === file.type);
  if (type) {
    if (file.size > attachmentLimits.source) return refused('is too large', `Images can be up to ${megabytes(attachmentLimits.source)}.`);
    const image = await createImageBitmap(file);
    let data = file.size > attachmentLimits.image ? undefined : await base64(file);
    let mimeType: Image['mimeType'] = type;
    if (data === undefined) {
      data = draw(image, redrawn, 0.85).split(',')[1]!;
      mimeType = 'image/jpeg';
    }
    const thumbnail = draw(image, small, 0.7);
    image.close();
    const attachment: Image = { kind: 'image', name: file.name, mimeType, data, thumbnail };
    return attachmentBytes(attachment) > attachmentLimits.image ? refused('is too large', 'It is still too large after redrawing it smaller.') : attachment;
  }
  if (!file.type.startsWith('text/') && !textNames.test(file.name)) return refused('not attached', 'Yokai attaches images and text files.');
  if (file.size > attachmentLimits.text) return refused('is too large', `Text files can be up to ${attachmentLimits.text / 1024} KB.`);
  const text = await file.text();
  return text.includes('\0') ? refused('not attached', 'Yokai attaches images and text files.') : { kind: 'text', name: file.name, text };
}

/** Reads each file, or says why it cannot go with a message. */
export function readAttachments(files: File[]) {
  return Promise.all(files.map(async (file) => {
    try {
      return await read(file);
    } catch {
      return { title: `${file.name} not attached`, text: 'It could not be read.' };
    }
  }));
}

/** Adds what fits beside what is already waiting. */
export function addAttachments(items: AgentAttachment[], read: (AgentAttachment | AttachmentProblem)[]) {
  const next = [...items];
  let problem: AttachmentProblem | undefined;
  let bytes = next.reduce((total, item) => total + attachmentBytes(item), 0);
  for (const item of read) {
    if (!('kind' in item)) problem = item;
    else if (next.length >= attachmentLimits.count) {
      problem = { title: `${item.name} not attached`, text: `A message takes up to ${attachmentLimits.count} attachments.` };
    } else if ((bytes += attachmentBytes(item)) > attachmentLimits.total) {
      bytes -= attachmentBytes(item);
      problem = { title: `${item.name} not attached`, text: `A message takes up to ${megabytes(attachmentLimits.total)} of attachments.` };
    } else next.push(item);
  }
  return { items: next, problem };
}

/** Errors of the same page, or of the server, take the place of those already waiting, so none go twice. */
export function placeErrors(items: AgentAttachment[], added: ErrorAttachment) {
  const at = items.findIndex((item) => item.kind === 'text' && item.errors && (added.errors.of === 'page' ? item.errors.of === 'page' && item.errors.from === added.errors.from : item.errors.of !== 'page'));
  if (at < 0) return addAttachments(items, [added]);
  const { items: rest, problem } = addAttachments(items.filter((_, index) => index !== at), [added]);
  return problem ? { items, problem } : { items: [...rest.slice(0, at), added, ...rest.slice(at, -1)], problem };
}

/** Puts terminal output with what waits in a message. The same output goes once. */
export function placeOutput(items: AgentAttachment[], added: OutputAttachment): { items: AgentAttachment[]; problem?: AttachmentProblem } {
  if (items.some((item) => item.kind === 'text' && item.terminal && item.name === added.name && item.text === added.text)) return { items };
  if (attachmentBytes(added) > attachmentLimits.text) return { items, problem: { title: 'Output not attached', text: `Text can be up to ${attachmentLimits.text / 1024} KB. Select less of it.` } };
  return addAttachments(items, [added]);
}
