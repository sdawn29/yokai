import { existsSync, readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { z } from 'zod';
import type { ToolDefinition } from './agent-tools';

const queryLength = 200;
const results = 6;
/** The most one section may take of a search result, so that several fit. */
const excerptBytes = 2_500;

/**
 * Yokai's own tool, offered to every agent: it looks things up in the documents that ship with this copy of Yokai. It
 * asks for no approval, since it reads only those documents.
 */
export const yokaiDocs: ToolDefinition = {
  name: 'yokai_docs',
  description: [
    'Look up Yokai, the app this conversation runs in, in its own documentation: features, settings, shortcuts, access levels, supported agents, MCP servers, worktrees, devices, stored data, troubleshooting and how Yokai is built.',
    'Use it before answering any question about Yokai itself, and answer from what it returns. If the documents do not say, tell the person so.',
    'Pass query to search, with the few words that matter, such as "pair phone". Pass page to read a whole page or one section, using a reference from a result, such as "user/worktrees.md" or "user/worktrees.md#merge-the-work". Pass neither for the list of pages.',
    'Pages under user/ say how to use Yokai. Pages under internals/ and operations/ are for people changing it.',
  ].join(' '),
  schema: {
    type: 'object', additionalProperties: false,
    properties: {
      query: { type: 'string', minLength: 1, maxLength: queryLength, description: 'Words to search for' },
      page: { type: 'string', minLength: 1, maxLength: queryLength, description: 'A page or section reference to read' },
    },
  },
};

const input = z.strictObject({
  query: z.string().trim().min(1).max(queryLength).optional(),
  page: z.string().trim().min(1).max(queryLength).optional(),
}).refine(({ query, page }) => query === undefined || page === undefined);

interface Section {
  /** What to pass as `page` to read it, such as `user/threads.md#fork`. */
  ref: string;
  level: number;
  heading: string;
  /** Its heading and its own text, without the sections below it. */
  text: string;
}

interface Page { name: string; title: string; sections: Section[] }

/** Splits a page at its headings, naming each section as GitHub names its anchor. */
export function sectionsOf(name: string, markdown: string): Section[] {
  const sections: Section[] = [];
  const used = new Map<string, number>();
  let lines: string[] = [];
  let fence = '';
  for (const line of markdown.split('\n')) {
    const mark = /^\s*(`{3,}|~{3,})/.exec(line)?.[1];
    if (mark && !fence) fence = mark;
    else if (mark && mark.startsWith(fence) && line.trim() === mark) fence = '';
    const [, hashes, heading] = (!fence && /^(#{1,6})\s+(.+?)\s*$/.exec(line)) || [];
    if (hashes && heading) {
      if (sections.length) sections.at(-1)!.text = lines.join('\n').trim();
      const plain = heading.replace(/\[([^\]]*)\]\([^)]*\)/g, '$1').replace(/[`*]/g, '');
      const slug = plain.toLowerCase().replace(/[^\p{L}\p{N}\s_-]/gu, '').replace(/\s/g, '-');
      const seen = used.get(slug) ?? 0;
      used.set(slug, seen + 1);
      sections.push({ ref: `${name}#${slug}${seen ? `-${seen}` : ''}`, level: hashes.length, heading: plain, text: '' });
      lines = [];
    }
    lines.push(line);
  }
  if (sections.length) sections.at(-1)!.text = lines.join('\n').trim();
  return sections;
}

/** People ask how to use Yokai far more often than why it was built so, and the decision log mentions everything. */
function weight(name: string) {
  // An index mentions every subject and answers none.
  if (name.endsWith('README.md')) return 0.6;
  if (name.startsWith('user/')) return 2;
  return /decisions|roadmap/.test(name) ? 0.6 : 1;
}

const commonWords = new Set(('a about an and any are as at be been but by can could do does for from get has have how i if in is it its me my not of on or '
  + 'our should so that the their them there these they this to use using was we were what when where which who why will with would yokai you your').split(' '));

function wordsOf(query: string) {
  const all = [...new Set(query.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? [])];
  const telling = all.filter((word) => !commonWords.has(word));
  return telling.length ? telling : all;
}

function cut(text: string, bytes: number, note: string) {
  if (Buffer.byteLength(text) <= bytes) return text;
  const room = Math.max(0, bytes - Buffer.byteLength(note) - 2);
  const kept = Buffer.from(text).subarray(0, room).toString('utf8').replace(/�+$/, '');
  return `${kept.slice(0, Math.max(kept.lastIndexOf('\n'), kept.lastIndexOf(' ')))}\n\n${note}`;
}

/** The paragraphs of a long section that mention most of the words, in their own order. */
function excerpt({ ref, text }: Section, words: string[]) {
  if (Buffer.byteLength(text) <= excerptBytes) return text;
  const paragraphs = text.split(/\n{2,}/).map((paragraph, index) => {
    const lower = paragraph.toLowerCase();
    return { paragraph, index, hits: index === 0 ? Infinity : words.filter((word) => lower.includes(word.replace(/(ing|es|s)$/, ''))).length };
  });
  const kept: typeof paragraphs = [];
  let size = 0;
  for (const part of [...paragraphs].sort((a, b) => b.hits - a.hits || a.index - b.index)) {
    const bytes = Buffer.byteLength(part.paragraph) + 2;
    if (kept.length > 1 && size + bytes > excerptBytes) continue;
    kept.push(part);
    size += bytes;
  }
  const chosen = kept.sort((a, b) => a.index - b.index).map(({ paragraph }) => paragraph).join('\n\n');
  return cut(`${chosen}\n\n(Shortened. Read all of it with page: "${ref}")`, excerptBytes + 200, `(Shortened. Read all of it with page: "${ref}")`);
}

export function openDocs(root: string) {
  const pages = new Map<string, Page>();
  for (const file of readdirSync(root, { recursive: true, encoding: 'utf8' }).filter((name) => name.endsWith('.md')).sort()) {
    const name = file.split(path.sep).join('/');
    const sections = sectionsOf(name, readFileSync(path.join(root, file), 'utf8'));
    if (sections[0]) pages.set(name, { name, title: sections[0].heading, sections });
  }
  if (!pages.size) throw new Error('No documents found.');
  const indexed = [...pages.values()].flatMap((page) => page.sections.map((section) => ({ page, section })));
  const database = new DatabaseSync(':memory:');
  database.exec("CREATE VIRTUAL TABLE sections USING fts5(title, heading, body, weight UNINDEXED, tokenize = 'porter unicode61')");
  const insert = database.prepare('INSERT INTO sections (rowid, title, heading, body, weight) VALUES (?, ?, ?, ?, ?)');
  indexed.forEach(({ page, section }, index) => { insert.run(index, page.title, section.heading, section.text, weight(page.name)); });
  const find = database.prepare('SELECT rowid AS id FROM sections WHERE sections MATCH ? ORDER BY bm25(sections, 4, 6, 1) * weight LIMIT ?');

  function list() {
    return ['Pages of the Yokai documentation. Pass one as page, or search with query.', '',
      ...[...pages.values()].map(({ name, title }) => `- ${name}: ${title}`)].join('\n');
  }

  return {
    pages: [...pages.values()],
    list,
    search(query: string, limitBytes: number) {
      const words = wordsOf(query);
      const found = words.length ? find.all(words.map((word) => `"${word}"`).join(' OR '), results).map(({ id }) => indexed[Number(id)]!) : [];
      if (!found.length) return `Nothing in the Yokai documentation matches ${JSON.stringify(query)}. Try other words.\n\n${list()}`;
      let text = '';
      for (const { page, section } of found) {
        const entry = `[${section.ref}] ${page.title}\n\n${excerpt(section, words)}`;
        const next = text ? `${text}\n\n---\n\n${entry}` : entry;
        if (text && Buffer.byteLength(next) > limitBytes) break;
        text = next;
      }
      return text;
    },
    read(reference: string, limitBytes: number) {
      const [name = '', anchor] = reference.replace(/^(\.?\/)?(docs\/)?/, '').split('#');
      const page = pages.get(name);
      if (!page) return undefined;
      if (!anchor) {
        const whole = page.sections.map(({ text }) => text).join('\n\n');
        if (Buffer.byteLength(whole) <= limitBytes) return whole;
        return `${page.sections[0]!.text}\n\nThis page is long. Read one of its sections by passing its reference as page:\n\n${
          page.sections.slice(1).map(({ ref }) => `- ${ref}`).join('\n')}`;
      }
      const start = page.sections.findIndex(({ ref }) => ref === `${name}#${anchor.toLowerCase()}`);
      if (start < 0) return undefined;
      const after = page.sections.findIndex(({ level }, index) => index > start && level <= page.sections[start]!.level);
      return page.sections.slice(start, after < 0 ? undefined : after).map(({ text }) => text).join('\n\n');
    },
  };
}

/** Beside the app's own folder once packaged, and at the top of the source folder otherwise. */
const packagedDocs = path.resolve(__dirname, '../../../../../docs');
export const docsFolder = existsSync(packagedDocs) ? packagedDocs : path.resolve(packagedDocs, '../../docs');
let opened: ReturnType<typeof openDocs> | undefined;

export function callYokaiDocs(args: unknown, limitBytes: number): { text: string; error?: undefined } | { error: string; text?: undefined } {
  const asked = input.safeParse(args ?? {});
  if (!asked.success) return { error: `Pass query or page, not both, of at most ${queryLength} characters.` };
  try {
    opened ??= openDocs(docsFolder);
  } catch {
    return { error: 'The Yokai documentation is missing from this copy of Yokai.' };
  }
  const { query, page } = asked.data;
  const text = page !== undefined ? opened.read(page, limitBytes) : query !== undefined ? opened.search(query, limitBytes) : opened.list();
  if (text === undefined) return { error: 'There is no such page. Call yokai_docs without arguments for the list, or search with query.' };
  return { text: cut(text, limitBytes, '(Cut short. Read a smaller section, or search with other words.)') };
}
