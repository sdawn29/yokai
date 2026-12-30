export interface FileLink { start: number; end: number; path: string; line?: number }

/** A path with a folder, or a bare name with a line, as compilers and test runners print them. */
const pattern = /(?<![\w@/\\.:~$%+-])(?:(?:\.{1,2}\/|\/)?(?:[\w@.+()[\]-]+\/)+[\w@.+-]*\.[a-z]\w{0,9}(?::(\d{1,7})(?::\d{1,7})?)?|[\w@+-][\w@.+-]*\.[a-z]\w{0,9}:(\d{1,7})(?::\d{1,7})?)(?![\w/\\@-])/gi;

export function fileLinks(text: string): FileLink[] {
  return [...text.matchAll(pattern)].flatMap(({ 0: found, 1: line, 2: named, index }) => {
    const path = found.replace(/(?::\d+){1,2}$/, '').replace(/^\.\//, '');
    // In `at total (src/total.ts:12)` the bracket is no part of the path, and in `app/(shop)/page.tsx` it is.
    const lead = /^\([^)]*$/.test(path) ? 1 : 0;
    // `example.com/index.html` is a website, and `localhost.dev:80` an address.
    if (/^(www\.|[\w-]+\.(com|org|net|io|dev|app)(\/|$))/i.test(path.slice(lead))) return [];
    const at = line ?? named;
    return [{ start: index + lead, end: index + found.length, path: path.slice(lead), ...(at && Number(at) > 0 && { line: Number(at) }) }];
  });
}
