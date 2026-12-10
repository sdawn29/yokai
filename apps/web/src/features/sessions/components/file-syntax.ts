import { common, createLowlight } from 'lowlight';

const highlighter = createLowlight(common);
const highlightLimit = 64 * 1024;
const languageByExtension: Record<string, string> = {
  cjs: 'javascript', mjs: 'javascript', jsx: 'javascript',
  cts: 'typescript', mts: 'typescript', tsx: 'typescript',
  diff: 'diff', patch: 'diff', sh: 'bash', zsh: 'bash',
  yml: 'yaml', svg: 'xml',
};

type HighlightNode = ReturnType<typeof highlighter.highlight>['children'][number];
type Token = { start: number; end: number; className: string };

export function fileSyntax(path: string, text: string) {
  const name = path.split(/[/\\]/).at(-1)?.toLowerCase() ?? '';
  const extension = name.includes('.') ? name.split('.').at(-1)! : name;
  const language = languageByExtension[extension] ?? extension;
  const tokens: Token[] = [];
  if (text.length > highlightLimit || !highlighter.registered(language)) {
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
