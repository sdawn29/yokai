import claude from '../../../../apps/web/src/features/sessions/assets/claude.svg';
import codex from '../../../../apps/web/src/features/sessions/assets/codex.svg';
import cursor from '../../../../apps/web/src/features/sessions/assets/cursor-cube.svg';
import grok from '../../../../apps/web/src/features/sessions/assets/grok.svg';

export interface Model { id: string; name: string; efforts: string[]; effort?: string; contexts?: string[] }
export interface Agent { id: string; name: string; logo: string; tone?: string; models: Model[] }

const levels = ['Low', 'Medium', 'High', 'Extra high', 'Max'];
const list = (agent: string, names: string[], efforts: (name: string) => string[], effort?: string, contexts?: string[]): Model[] =>
  names.map((name) => ({ id: agent + ':' + name, name, efforts: efforts(name), effort, contexts }));

export const agents: Agent[] = [
  { id: 'claude', name: 'Claude Code', logo: claude, models: list('claude', ['Opus 5.6', 'Sonnet 5.6', 'Fable 5.2', 'Haiku 5.5', 'Opus 5.5', 'Sonnet 5.5',
    'Fable 5.1', 'Haiku 4.5', 'Sonnet 5', 'Opus 5', 'Fable 5', 'Opus 4.8', 'Opus 4.7', 'Opus 4.6'], (name) => name === 'Haiku 4.5' ? [] : levels, 'Medium') },
  { id: 'codex', name: 'Codex', logo: codex, tone: 'logo-dark', models: list('codex', ['GPT-6.3-Astra', 'GPT-6.2-Sol', 'GPT-6.2-Sol Mini'], () => levels.slice(0, 4), 'Medium') },
  { id: 'cursor', name: 'Cursor', logo: cursor, tone: 'logo-light', models: list('cursor', ['Composer 3', 'Sonnet 5.6', 'GPT-6.3-Astra'], () => levels.slice(0, 3), 'High', ['200K', '1M']) },
  { id: 'grok', name: 'Grok Build', logo: grok, tone: 'logo-light', models: list('grok', ['Grok 5 Code', 'Grok 5 Fast'], () => levels.slice(0, 3), 'Medium') },
];
/** Before Codex has answered, one row stands for its default. */
export const loading: Agent[] = agents.map((agent) => agent.id === 'codex' ? { ...agent, models: [{ id: 'codex', name: 'Codex', efforts: [] }] } : agent);
