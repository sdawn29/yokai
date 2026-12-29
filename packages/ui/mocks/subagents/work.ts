// Subagents and background commands, with only what each agent can report. Cursor alone reports steps.
import { call, edit, read, run } from '../tool-context/calls';
import type { Call } from '../tool-context/calls';

export type Status = 'running' | 'completed' | 'failed' | 'stopped';
/** A piece of a subagent's work: calls, or something it said. */
export type Part = { calls: Call[] } | { said: string };
export interface Work { id: string; kind: 'subagent' | 'shell'; name: string; status: Status; task?: string; owner?: string; canStop?: boolean; parts?: Part[]; progress?: string; output?: string }
export type State = 'several' | 'plain' | 'long' | 'empty';

const src = 'apps/web/src/';
const search = (subject: string, place: string, result: string) => call({ action: 'search', subject, place, result }, { title: `Search ${subject}` });
const inWeb = (item: Call): Call => ({ ...item, say: { ...item.say, place: 'apps/web/src' } });
const live = (item: Call): Call => ({ ...item, status: 'in_progress', say: { ...item.say, result: undefined } });

const finding = 'Three settings pages read the theme on their own.\n\nGeneral and Appearance use the shared hook. Devices reads storage directly, so it misses changes until it reopens. Moving it to the hook is a two-line change.';
const several = (): Work[] => [
  { id: 'move', kind: 'subagent', name: 'Move Devices to the theme hook', status: 'running', task: 'Make the Devices page use the shared theme hook, then run its tests.',
    parts: [{ said: 'I’ll check how the other pages use the hook.' }, { calls: [search('useTheme', 'src', '6 matches'), read('general.tsx', 140, src), read('appearance.tsx', 96, src)] },
      { said: 'Devices can use it the same way.' }, { calls: [inWeb(edit('devices.tsx', 2, 9)), live(run('pnpm --filter @yokai/web test', ''))] }] },
  { id: 'docs', kind: 'subagent', name: 'Check the docs for old names', status: 'running', task: 'Find pages in docs that still use the old setting names.',
    parts: [{ calls: [search('Color mode', 'docs', '4 matches'), live(read('settings.md', undefined, 'docs/user/'))] }] },
  { id: 'dev', kind: 'shell', name: 'pnpm storybook', status: 'running', canStop: true, output: 'Storybook 10.4 started\nLocal: http://localhost:6006/' },
  { id: 'find', kind: 'subagent', name: 'Find where the theme is read', status: 'completed', task: 'List every place that reads the theme setting, and say which do it on their own.', output: finding,
    parts: [{ calls: [search('theme', 'src', '31 matches'), read('general.tsx', 140, src), read('appearance.tsx', 96, src), read('devices.tsx', 210, src)] }, { said: finding }] },
  { id: 'shots', kind: 'subagent', name: 'Compare the screenshots', status: 'failed', owner: 'Find where the theme is read', task: 'Compare the settings pages in dark and light.', output: 'Could not open the preview: connection refused',
    parts: [{ calls: [{ ...run('pnpm shot settings', 'connection refused'), status: 'failed' }] }] },
  { id: 'types', kind: 'shell', name: 'pnpm typecheck', status: 'completed', output: 'packages/ui: Done\napps/web: Done' },
];
const plain = (): Work[] => [
  { id: 'a', kind: 'subagent', name: 'Explorer', status: 'running', canStop: true, progress: 'Read settings.md' },
  { id: 'b', kind: 'subagent', name: 'Reviewer', status: 'completed', output: finding },
  { id: 'c', kind: 'subagent', name: 'Tester', status: 'stopped' },
];
const long = (): Work[] => [
  { id: 'l1', kind: 'subagent', name: 'Go through every settings page and list each control that does not use the shared field components', status: 'running', canStop: true,
    task: 'Go through every settings page and list each control that does not use the shared field components. Include the file, the line and what should replace it. Skip the pages that are only shown on a phone, since they have a design of their own, and do not change any code.',
    parts: [{ calls: ['general', 'appearance', 'devices', 'providers', 'permissions', 'connected-services-with-a-long-name'].map((name) => read(`${name}.tsx`, 120, src)) }, { calls: [live(read('shortcuts.tsx', undefined, src))] }] },
  { id: 'l2', kind: 'shell', name: 'NODE_OPTIONS=--max-old-space-size=8192 pnpm --filter @yokai/web exec vite build --watch', status: 'running', canStop: true, output: 'watching for file changes' },
  ...Array.from({ length: 9 }, (_, index): Work => ({ id: `d${index}`, kind: 'subagent', name: `Check settings page ${index + 1}`, status: index === 4 ? 'failed' : 'completed', output: index === 4 ? 'The page has no tests to run' : `Page ${index + 1} uses the shared fields everywhere.` })),
];
export const workFor = (state: State): Work[] => state === 'several' ? several() : state === 'plain' ? plain() : state === 'long' ? long() : [];
