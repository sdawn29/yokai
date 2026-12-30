import claude from './assets/claude.svg';
import codex from './assets/codex.svg';
import cursor from './assets/cursor-cube.svg';
import grok from './assets/grok.svg';

const agents = [
  { name: 'Claude Code', mark: claude, tint: undefined }, { name: 'Codex', mark: codex, tint: 'logo-dark' },
  { name: 'Grok Build', mark: grok, tint: 'logo-light' }, { name: 'Cursor', mark: cursor, tint: 'logo-light' },
];

export function Agents() {
  return <ul className="mt-8 flex list-none flex-wrap gap-x-8 gap-y-4 p-0 text-heading">
    {agents.map(({ name, mark, tint }) => <li key={name} className="inline-flex items-center gap-2 whitespace-nowrap">
      <img src={mark} alt="" width={20} height={20} className={`size-5 ${tint ?? ''}`} />{name}</li>)}
  </ul>;
}
