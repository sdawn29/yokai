import { ExtensionError } from '@yokai/sdk';
import type { Json } from '@yokai/sdk';

type JsonObject = Record<string, Json>;

export function isObject(value: Json | undefined): value is JsonObject {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function invalidDescription(): never {
  throw new ExtensionError('INVALID_OUTPUT', 'Jira returned an invalid issue description.');
}

function render(node: Json): string {
  if (!isObject(node) || typeof node.type !== 'string' ||
      (node.content !== undefined && !Array.isArray(node.content))) invalidDescription();
  if (node.type === 'text') return typeof node.text === 'string' ? node.text : invalidDescription();
  if (node.type === 'hardBreak') return '\n';
  if (node.type === 'rule') return '---';
  if (node.type === 'media') return '[Attachment]';

  const attrs = isObject(node.attrs) ? node.attrs : {};
  if (node.type === 'mention' || node.type === 'status') return typeof attrs.text === 'string' ? attrs.text : '';
  if (node.type === 'inlineCard' || node.type === 'blockCard') return typeof attrs.url === 'string' ? attrs.url : '';
  if (node.type === 'emoji') return typeof attrs.text === 'string' ? attrs.text
    : typeof attrs.shortName === 'string' ? attrs.shortName : '';

  const children = (node.content ?? []).map(render);
  switch (node.type) {
    case 'paragraph':
    case 'heading':
    case 'codeBlock':
      return children.join('');
    case 'bulletList':
    case 'orderedList': {
      const order = typeof attrs.order === 'number' && Number.isSafeInteger(attrs.order) && attrs.order >= 0 ? attrs.order : 1;
      return children.map((item, index) => {
        const prefix = node.type === 'orderedList' ? `${order + index}. ` : '- ';
        return prefix + item.replaceAll('\n', '\n' + ' '.repeat(prefix.length));
      }).join('\n');
    }
    case 'blockquote':
      return children.join('\n\n').split('\n').map((line) => '> ' + line).join('\n');
    case 'tableRow':
      return children.map((cell) => cell.replace(/\n+/g, ' ')).join(' | ');
    case 'table':
    case 'listItem':
      return children.join('\n');
    default:
      return children.filter(Boolean).join('\n\n');
  }
}

export function descriptionText(description: Json | undefined): string {
  if (description === null) return '';
  if (!isObject(description) || description.type !== 'doc' || description.version !== 1 ||
      !Array.isArray(description.content)) invalidDescription();
  const text = render(description);
  if (new TextEncoder().encode(text).byteLength > 60 * 1024) {
    throw new ExtensionError('INVALID_OUTPUT', 'Jira issue description exceeds the display limit.');
  }
  return text;
}
