import { all, createLowlight } from 'lowlight';
import { activityFileBytes } from '@yokai/workbench-contract';

const highlighter = createLowlight(all);

/** Whole names, for files whose language their ending does not say. */
const languageByName: Record<string, string> = {
  dockerfile: 'dockerfile', makefile: 'makefile', gnumakefile: 'makefile', 'cmakelists.txt': 'cmake', gemfile: 'ruby', rakefile: 'ruby',
  '.bashrc': 'bash', '.zshrc': 'bash', '.profile': 'bash', '.bash_profile': 'bash', '.zprofile': 'bash',
  '.npmrc': 'ini', '.editorconfig': 'ini', '.gitconfig': 'ini', 'cargo.lock': 'ini', 'yarn.lock': 'yaml',
};
/** Endings highlight.js does not already know by that name. */
const languageByExtension: Record<string, string> = {
  cjs: 'javascript', mjs: 'javascript', cts: 'typescript', mts: 'typescript', tsx: 'typescript',
  vue: 'xml', svelte: 'xml', astro: 'xml', plist: 'xml', jsonc: 'json', json5: 'json',
  cc: 'cpp', cxx: 'cpp', hh: 'cpp', m: 'objectivec', conf: 'ini', cfg: 'ini', env: 'ini',
};

function languageOf(path: string) {
  const name = path.split(/[/\\]/).at(-1)?.toLowerCase() ?? '';
  if (name.startsWith('.env')) return 'ini';
  if (name.startsWith('dockerfile.')) return 'dockerfile';
  const extension = name.slice(name.lastIndexOf('.') + 1);
  const language = languageByName[name] ?? languageByExtension[extension] ?? extension;
  return highlighter.registered(language) ? language : undefined;
}

type HighlightNode = ReturnType<typeof highlighter.highlight>['children'][number];
type Token = { start: number; end: number; className: string };

export function fileSyntax(path: string, text: string) {
  const language = languageOf(path);
  const tokens: Token[] = [];
  if (text.length > activityFileBytes || !language) {
    return [{ start: 0, end: text.length, className: '' }];
  }

  let offset = 0;
  function collect(nodes: HighlightNode[], parentClass = '') {
    for (const node of nodes) {
      if (node.type === 'text') {
        tokens.push({ start: offset, end: offset + node.value.length, className: parentClass });
        offset += node.value.length;
      } else if (node.type === 'element') {
        const classes = node.properties.className;
        collect(node.children, Array.isArray(classes) ? [parentClass, ...classes].filter(Boolean).join(' ') : parentClass);
      }
    }
  }

  collect(highlighter.highlight(language, text).children);
  return tokens;
}

export type Segment = { text: string; className: string };

/** The same colouring cut into lines, so a diff can colour each line as part of its whole file. */
export function lineSyntax(path: string, text: string) {
  const lines: Segment[][] = [[]];
  for (const { start, end, className } of fileSyntax(path, text)) {
    text.slice(start, end).split('\n').forEach((part, index) => {
      if (index) lines.push([]);
      if (part) lines.at(-1)!.push({ text: part.replace(/\r$/, ''), className });
    });
  }
  return lines;
}
