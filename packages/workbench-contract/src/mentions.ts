/** A file named in a message is written `[name](path)`, which an agent reads as it is and a reply links the same way. */
const pattern = /(\[[^[\]\n]+\]\((?:<[^<>\n]+>|[^\s()<>]+)\))/;

const nameOf = (path: string) => path.slice(Math.max(path.lastIndexOf('/'), path.lastIndexOf('\\')) + 1);

/** A path that cannot be written this way, such as one with brackets in its name, stays as plain text. */
export function formatMention(path: string) {
  const name = nameOf(path);
  const written = `[${name}](${/[\s()]/.test(path) ? `<${path}>` : path})`;
  return pattern.exec(written)?.[0] === written && !path.includes('://') ? written : path;
}

export interface Mention {
  name: string;
  path: string;
}

/** Text cut into its prose and the files it names. Only what `formatMention` writes counts, so other links stay text. */
export function splitMentions(text: string): (string | Mention)[] {
  const parts: (string | Mention)[] = [];
  let prose = '';
  for (const part of text.split(pattern)) {
    const target = /^\[[^\]]+\]\(<?(.*?)>?\)$/.exec(part)?.[1];
    if (target && formatMention(target) === part) {
      if (prose) parts.push(prose);
      parts.push({ name: nameOf(target), path: target });
      prose = '';
    } else prose += part;
  }
  if (prose) parts.push(prose);
  return parts;
}

/** The text as a person reads it, with each mentioned file by its name. */
export const plainMentions = (text: string) => splitMentions(text).map((part) => typeof part === 'string' ? part : part.name).join('');
