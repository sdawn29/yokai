// The GitLab screens as block data. Only facts GitLab already sends are used.
import type { Action, Block, Finding, Note, Row } from './blocks';

export type Tab = 'overview' | 'changes';
export type Place = { at: 'list' } | { at: 'create' } | { at: 'request'; iid: number; tab: Tab; file?: string };
export type Input = { whose: 'review' | 'yours'; note: string; sent: (Note & { sending: boolean })[]; approval: 'none' | 'sending' | 'given';
  review: 'none' | 'running' | 'done'; asking: boolean; tree: boolean; ran: string; before?: string; branch: 'request' | 'none'; moved: boolean; title: string; target: string; draft: string; agent: string; model: string; editing?: string; comments: Record<string, string> };
export type Known = { at?: number; busy?: boolean; failed?: boolean };

const requests: (Row & { iid: number; whose: 'review' | 'yours'; author: string })[] = [
  { iid: 17, whose: 'review', author: 'alex', id: '17', icon: 'branch', title: 'Cache the model list between launches', meta: '!17, alex, 3 days ago', group: 'Waiting for your review',
    facts: [{ text: 'Pipeline failed', state: 'failed' }, { text: '4 comments', icon: 'comment' }] },
  { iid: 21, whose: 'review', author: 'mira', id: '21', icon: 'branch', title: 'Retry a dropped stream once', meta: '!21, mira, 5 hours ago', group: 'Waiting for your review',
    facts: [{ text: 'Pipeline running', state: 'running' }] },
  { iid: 14, whose: 'review', author: 'jun', id: '14', icon: 'branch', title: 'Draft: Split the request log by day', meta: '!14, jun, last week', group: 'Others',
    facts: [{ text: 'Conflicts', state: 'attention' }, { text: '1 comment', icon: 'comment' }] },
  { iid: 12, whose: 'review', author: 'alex', id: '12', icon: 'branch', title: 'Name the model in every error', meta: '!12, alex, 2 weeks ago', group: 'Others',
    facts: [{ text: 'Pipeline passed', state: 'on' }] },
  { iid: 19, whose: 'yours', author: 'you', id: '19', icon: 'branch', title: 'Report token counts for local models', meta: '!19, you, yesterday',
    facts: [{ text: 'Pipeline passed', state: 'on' }, { text: '2 comments', icon: 'comment' }] },
];
const strip = ({ id, icon, title, meta, group, facts }: Row): Row => ({ id, icon, title, meta, group, facts, open: 'open' });
const column = (gap: 4 | 8 | 12 | 16, blocks: Block[], padding?: 12): Block => ({ type: 'column', gap, padding, blocks });

const late = (known: Known): Block[] => known.failed
  ? [{ type: 'notice', tone: 'caution', title: 'Could not update', text: 'GitLab did not answer. This is what it said last.', actions: [{ id: 'refresh', label: 'Try again' }] }] : [];

export function listScreen(input: Input, known: Known): Block[] {
  const heading: Block = { type: 'heading', title: 'platform/model-service', icon: 'folder', updated: known };
  if (!known.at) return [heading, column(16, [{ type: 'bones', shape: 'list' }], 12)];
  const count = (whose: string) => String(requests.filter((item) => item.whose === whose).length);
  return [heading, column(16, [...late(known),
    input.branch === 'request' ? { type: 'list', id: 'branch', label: 'This branch', rows: [strip(requests[4]!)] }
      : { type: 'row', gap: 8, blocks: [column(4, [{ type: 'text', text: 'token-counts has no merge request' }, { type: 'text', quiet: true, text: '2 commits ahead of main' }]),
        { type: 'actions', actions: [{ id: 'create', label: 'Create merge request', style: 'primary' }] }] },
    { type: 'field', id: 'whose', label: 'Whose requests', kind: 'tabs', value: input.whose,
      options: [{ value: 'review', label: 'For review', suffix: count('review') }, { value: 'yours', label: 'Yours', suffix: count('yours') }] },
    { type: 'list', id: 'requests', label: 'Requests', searchable: true, rows: requests.filter((item) => item.whose === input.whose).map(strip) },
  ], 12)];
}

const files: (Row & { diff: string })[] = [
  { id: 'models.md', title: 'models.md', meta: 'docs', open: 'file', lines: { added: 6, removed: 0 }, diff: '@@ -8,0 +9,2 @@\n+The model list is kept between launches.\n+Refresh it from Settings.' },
  { id: 'cache.ts', title: 'cache.ts', meta: 'src/models', open: 'file', lines: { added: 4, removed: 1 },
    diff: '@@ -12,3 +12,6 @@\n export async function models() {\n-  const list = await read();\n+  const saved = await store.read();\n+  if (saved) return saved;\n+  const list = await read();\n+  await store.write(list);\n   return list;' },
  { id: 'store.ts', title: 'store.ts', meta: 'src/models', open: 'file', lines: { added: 38, removed: 0 }, diff: '@@ -0,0 +1,3 @@\n+export const store = {\n+  read, write,\n+};' },
  { id: 'picker.tsx', title: 'picker.tsx', meta: 'src/ui', open: 'file', lines: { added: 12, removed: 7 }, diff: '@@ -20,2 +20,2 @@\n-  const list = useSlow(models);\n+  const list = use(models());\n   return <Picker items={list} />;' },
  { id: 'cache.test.ts', title: 'cache.test.ts', meta: 'test', open: 'file', lines: { added: 26, removed: 2 }, diff: "@@ -4,2 +4,3 @@\n test('reads once', async () => {\n+  await models();\n   await models();" },
];

/** What the agent found, drawn under the file it is about. */
const findings: Record<string, Finding> = {
  'cache.ts': { id: 'cache.ts', level: { text: 'High', state: 'failed' }, title: 'A deleted model stays in the list', line: 14, text: 'Nothing clears the saved list, so the picker offers a model that is gone.',
    diff: '+  const saved = await store.read();\n+  if (saved) return saved;\n+  const list = await read();' },
  'store.ts': { id: 'store.ts', level: { text: 'Medium', state: 'attention' }, title: 'Two launches can write at once', line: 2, text: 'Write to a temporary file, then rename it.',
    diff: '+export const store = {\n+  read, write,\n+};' },
};
const size = '5 files, 86 added, 10 removed';

/** Each agent's models, its default from Settings first. */
const agents: Record<string, { label: string; models: string[] }> = {
  claude: { label: 'Claude Code', models: ['Opus 5.5', 'Fable 5.2', 'Sonnet 5.5', 'Haiku 5.5'] },
  codex: { label: 'Codex', models: ['GPT-6.3-Astra', 'GPT-6.2-Sol'] },
};
export const defaultModel = (agent: string) => agents[agent]!.models[0]!;
export const reviewer = (agent: string, model: string) => `${agents[agent]!.label}, ${model}`;

/** What needs an answer comes first. The code ends at the line the thread is about. */
const threads = (input: Input): Block[] => [
  { type: 'thread', file: 'src/models/cache.ts:14', resolved: false, diff: ' export async function models() {\n-  const list = await read();\n+  const saved = await store.read();\n+  if (saved) return saved;',
    comments: [{ author: 'mira', time: '3 hours ago', text: 'Should this be cleared when a model is deleted?' }, { author: 'alex', time: '2 hours ago', text: 'Yes, that is missing. I will add it.' }] },
  { type: 'thread', comments: [{ author: 'jun', time: '2 days ago', text: 'Opening the picker feels instant now.' }] },
  ...input.sent.map((note): Block => ({ type: 'thread', comments: [note] })),
  { type: 'thread', file: 'src/models/store.ts:2', resolved: true, diff: '+export const store = {\n+  read, write,', comments: [{ author: 'jun', time: 'yesterday', text: 'Can this reuse the settings store?' }] },
];

export function requestScreen(place: Extract<Place, { at: 'request' }>, input: Input, known: Record<'head' | 'body' | 'comments', Known>): Block[] {
  const request = requests.find((item) => item.iid === place.iid)!;
  const mine = request.whose === 'yours';
  const approved = input.approval === 'given';
  const heading: Block = { type: 'heading', title: `!${place.iid}`, back: true, link: true, updated: { at: known.head.at, busy: known.head.busy || known.body.busy || known.comments.busy } };
  const title: Block = { type: 'text', text: request.title, strong: true };
  if (!known.head.at) return [heading, column(12, [title, { type: 'bones', shape: 'page' }], 12)];
  const top: Block[] = [...late(known.head),
    column(8, [title,
      { type: 'facts', items: [{ text: 'Open', state: 'off' }, { text: request.author, icon: 'user' }, { text: request.meta!.split(', ')[2]!, icon: 'clock' }] },
      { type: 'branches', source: mine ? 'token-counts' : 'model-cache', target: 'main' }]),
    { type: 'field', id: 'tab', label: 'Merge request', kind: 'tabs', value: place.tab, options: [
      { value: 'overview', label: 'Overview' }, { value: 'changes', label: 'Changes', suffix: '5' }] }];
  const approve: Block[] = mine ? [] : [{ type: 'footer', text: approved ? 'You approved this' : input.approval === 'sending' ? 'Approving' : 'Needs 1 approval',
    actions: approved ? [{ id: 'unapprove', label: 'Revoke approval' }] : [{ id: 'approve', label: 'Approve', style: 'primary' }] }];
  const page = (body: Block[], footer: Block[] = []) => [heading, column(16, [...top, ...body], 12), ...footer];

  if (!known.body.at) return page([{ type: 'bones', shape: place.tab === 'overview' ? 'text' : 'list' }]);
  switch (place.tab) {
    case 'overview': {
      // What stops the merge, each with its next step. What is fine is one quiet line.
      const left: Row[] = [
        { id: 'pipeline', icon: 'checks', title: 'Pipeline failed', facts: [{ text: 'unit-tests', state: 'failed' }, { text: 'lint', state: 'failed' }], actions: [{ id: 'pipeline', label: 'Open' }] },
        ...(approved ? [] : [{ id: 'approval', icon: 'user' as const, title: '1 approval needed', meta: mine ? 'Asked mira and jun' : 'Asked you and jun' }]),
        { id: 'threads', icon: 'comment', title: '1 unresolved thread', meta: 'src/models/cache.ts:14', actions: [{ id: 'threads', label: 'Show' }] },
      ];
      return page([{ type: 'row', gap: 16, blocks: [
        column(8, [{ type: 'list', id: 'left', label: `${left.length} things left before it can merge`, rows: left },
          { type: 'facts', items: [{ text: 'No conflicts', state: 'on' }, ...(approved ? [{ text: 'Approved by you', state: 'on' as const }] : [])] }]),
        column(16, [
          column(8, [{ type: 'text', label: true, text: 'Description' },
            { type: 'text', text: 'Reads the model list once and keeps it, so the picker opens without waiting. The saved list is replaced whenever a provider is added or removed.' }]),
          column(8, [{ type: 'text', label: true, text: 'Details' },
            { type: 'facts', items: [{ text: size, icon: 'diff' }, { text: 'Labels: performance, models' }, { text: 'Updated 2 hours ago', icon: 'clock' }] }])])] },
        // Each part shows as soon as it is there, so slow comments never hold back the rest.
        column(8, [{ type: 'text', id: 'comments', label: true, text: known.comments.at ? `${4 + input.sent.length} comments` : 'Comments' }, ...(known.comments.at ? threads(input) : [{ type: 'bones' as const, shape: 'comments' as const }])]),
        column(8, [{ type: 'field', id: 'note', label: 'Add a comment', kind: 'textarea', value: input.note }, { type: 'actions', actions: [{ id: 'post', label: 'Post comment' }] }]),
      ], approve);
    }
    case 'changes': {
      const found = input.review === 'done';
      // The review sits above the files, which stay readable while it runs.
      const review: Block[] = input.review === 'running' ? [column(8, [{ type: 'facts', items: [{ text: 'Reviewing', state: 'running' }, { text: input.ran, icon: 'user' }] },
        { type: 'text', quiet: true, text: 'You can go on reading or leave. Findings appear under their files.' }, { type: 'actions', actions: [{ id: 'stop', label: 'Stop', style: 'danger' }] }])]
        : found ? [column(8, [{ type: 'facts', items: [{ text: '1 high', state: 'failed' }, { text: '1 medium', state: 'attention' }, { text: input.ran, icon: 'user' }, { text: '1 min ago', icon: 'clock' }] },
          { type: 'actions', actions: [{ id: 'send', label: 'Send to thread' }] }])] : [];
      const start: Action[] = input.review === 'running' ? [] : [{ id: 'ask', label: found ? 'Review again' : 'Review with agent', ...(mine && { style: 'primary' }) }];
      const footer: Block[] = approve.length ? approve.map((item) => item.type === 'footer' ? { ...item, actions: [...start, ...item.actions] } : item)
        : start.length ? [{ type: 'footer', text: 'Nothing is posted to GitLab', actions: start }] : [];
      return page([
        ...(input.moved ? [{ type: 'notice' as const, tone: 'info' as const, title: 'New commits', text: 'You are reading the changes as they were.', actions: [{ id: 'show', label: 'Show the new changes' }] }] : []),
        ...review,
        { type: 'list', id: 'files', label: '5 files', tree: input.tree ? 'open' : 'closed', rows: files.map(({ diff, ...file }): Row => {
          const note = found ? findings[file.id] : undefined;
          return { ...file, ...(file.id === place.file && { diff }),
            ...(note && { notes: [{ ...note, text: input.comments[note.id] ?? note.text, editing: input.editing === note.id }] }) };
        }) }], input.moved ? [] : footer);
    }
  }
}

/** Opens over the pane, as an action's dialog does today. */
export const reviewDialog = (input: Input): Block[] => [
  { type: 'text', text: 'Your agent reads these changes and lists bugs and risks under their files. You choose which go to the thread.' },
  { type: 'facts', items: [{ text: size, icon: 'diff' }, { text: 'Commit 4f2c1a9', icon: 'branch' }] },
  { type: 'row', gap: 12, blocks: [
    { type: 'field', id: 'agent', label: 'Reviewing agent', kind: 'select', value: input.agent, options: Object.entries(agents).map(([value, { label }]) => ({ value, label })) },
    { type: 'field', id: 'model', label: 'Model', kind: 'select', value: input.model, options: agents[input.agent]!.models.map((name) => ({ value: name, label: name })) }] },
  { type: 'text', quiet: true, text: input.review === 'done' ? 'The 2 findings you have are replaced when this review ends.' : 'Nothing is posted to GitLab.' },
  { type: 'actions', end: true, actions: [{ id: 'keep', label: 'Cancel' }, { id: 'review', label: 'Start review', style: 'primary' }] }];

export const createScreen = (input: Input): Block[] => [{ type: 'heading', title: 'New merge request', back: true },
  column(16, [{ type: 'branches', source: 'token-counts', target: input.target },
    { type: 'row', gap: 12, blocks: [
      column(8, [{ type: 'field', id: 'target', label: 'Target branch', kind: 'select', value: input.target, options: [{ value: 'main', label: 'main' }, { value: 'release', label: 'release' }] }]),
      column(8, [{ type: 'field', id: 'draft', label: 'Mark as draft', kind: 'switch', value: input.draft }])] },
    { type: 'field', id: 'title', label: 'Title', kind: 'text', value: input.title },
    { type: 'field', id: 'description', label: 'Description', kind: 'textarea', value: 'Counts prompt and reply tokens for local models and shows them in Summary.' }], 12),
  { type: 'footer', text: 'Pushes 2 commits first', actions: [{ id: 'back', label: 'Cancel' }, { id: 'submit', label: 'Push and create', style: 'primary' }] }];
