import claude from '../../../../apps/web/src/features/sessions/assets/claude.svg?inline';
import codex from '../../../../apps/web/src/features/sessions/assets/codex.svg?inline';
import grok from '../../../../apps/web/src/features/sessions/assets/grok.svg?inline';
import cursor from '../../../../apps/web/src/features/sessions/assets/cursor-cube.svg?inline';

export const agents = {
  claude: { name: 'Claude Code', logo: claude, tone: '', models: ['Default', 'Opus', 'Sonnet', 'Haiku'] },
  codex: { name: 'Codex', logo: codex, tone: 'logo-dark', models: ['Codex default'] },
  grok: { name: 'Grok Build', logo: grok, tone: 'logo-light', models: ['Grok default'] },
  cursor: { name: 'Cursor', logo: cursor, tone: 'logo-light', models: ['Cursor default'] },
} as const;
export type Agent = keyof typeof agents;
export const Logo = ({ agent, size = 18 }: { agent: Agent; size?: number }) => <img src={agents[agent].logo} alt="" className={`shrink-0 object-contain ${agents[agent].tone}`} style={{ width: size, height: size }} />;
