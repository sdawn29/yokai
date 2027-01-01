// More to customise. E adds a Conversation page and shows a live sample on it and on Appearance. F puts the same rows on today's pages.
import type { CSSProperties, ReactNode } from 'react';
import { ChevronRightIcon, ClockIcon, EyeIcon, FileTypeIcon, LaptopIcon, SplitViewIcon, UnifiedViewIcon, WorktreeIcon } from '../../src';
import { git } from './git';
import type { PageId, Values } from './content';
import { card } from './parts';
import type { Design, Group, Row } from './parts';
import type { State } from './providers';

type Options = { value: string; label: string; icon: ReactNode }[];
type Pick<T> = { [K in keyof Values]: Values[K] extends T ? K : never }[keyof Values];
export interface Make {
  design: Design; values: Values; state: State; say(text: string): void;
  set(patch: Partial<Values>): void;
  row(key: keyof Values, label: string, text: string | undefined, control: ReactNode): Row;
  toggle(key: Pick<boolean>, label: string, text?: string): Row;
  choice(key: Pick<string>, label: string, text: string | undefined, options: readonly (readonly [string, string])[]): Row;
  segments(key: Pick<string>, label: string, text: string | undefined, options: readonly (readonly [string, string])[], icons?: Options): Row;
}

/** Rows the app does not have in Settings today. The stage can mark them. */
export const newRows = ['uiFont', 'codeFont', 'codeSize', 'width', 'times', 'timeFormat', 'work', 'spelling', 'diffWrap', 'sidebarSort', 'sidebarWidth', 'peek',
  'sidebarAlerts', 'quiet', 'runIn', 'branchPrefix', 'diverged', 'switching', 'fetchEvery', 'newFiles', 'pushAfter', 'changesOpen', 'worktreeMerge', 'removeWorktree',
  'requestDraft', 'requestText', 'requestMethod', 'deleteBranch', 'gitVersion', 'gitAuthor', 'github', 'gitlabHost', 'tabWidth', 'lineNumbers', 'cursorShape', 'copyOnSelect', 'optionMeta'];

const uiFonts = { system: 'var(--mock-sans)', avenir: "'Avenir Next', var(--mock-sans)", helvetica: "'Helvetica Neue', var(--mock-sans)", verdana: 'Verdana, var(--mock-sans)' };
const codeFonts = { system: 'var(--mock-mono)', menlo: 'Menlo, var(--mock-mono)', monaco: 'Monaco, var(--mock-mono)', courier: "'Courier New', var(--mock-mono)" };
export const fontStyle = (values: Values) => ({ '--font-sans': uiFonts[values.uiFont as keyof typeof uiFonts], '--font-mono': codeFonts[values.codeFont as keyof typeof codeFonts] }) as CSSProperties;

export function withMore(pages: Record<PageId, Group[]>, make: Make): Record<PageId, Group[]> {
  const { design, values, toggle, choice, segments } = make;
  const preview = design === 'e';
  const group = (page: PageId, label: string) => pages[page].find((item) => item.label === label)!;
  const add = (page: PageId, label: string, ...rows: Row[]): Group => ({ ...group(page, label), rows: [...group(page, label).rows ?? [], ...rows] });
  const own = (page: PageId, label: string, ids: string[]) => (group(page, label).rows ?? []).filter(({ id }) => ids.includes(id));

  const fonts: Group = { label: 'Fonts', rows: [
    choice('uiFont', 'Interface font', undefined, [['system', 'System'], ['avenir', 'Avenir Next'], ['helvetica', 'Helvetica Neue'], ['verdana', 'Verdana']]),
    choice('codeFont', 'Code font', 'Also used by the terminal.', [['system', 'System'], ['menlo', 'Menlo'], ['monaco', 'Monaco'], ['courier', 'Courier New']]),
    choice('codeSize', 'Code size', 'In replies, file previews and diffs.', ['12', '13', '14', '16'].map((size) => [size, `${size} px`] as const)),
  ] };
  const width = segments('width', 'Conversation width', undefined, [['standard', 'Standard'], ['wide', 'Wide'], ['full', 'Full']]);
  const times = segments('times', 'Message times', undefined, [], [
    { value: 'hover', label: 'On hover', icon: <EyeIcon size={16} /> }, { value: 'always', label: 'Always', icon: <ClockIcon size={16} /> }]);
  const format = segments('timeFormat', 'Show time as', undefined, [['age', 'Age'], ['clock', 'Clock']]);
  const work = segments('work', 'Activity', 'The calls an agent made. Any line still opens and closes by itself.', [['closed', 'Closed'], ['running', 'Open while running'], ['open', 'Open']]);
  const spelling = toggle('spelling', 'Check spelling in the message box');
  const wrap = toggle('diffWrap', 'Wrap long lines in diffs');
  const diff = segments('diffView', 'Diff layout', undefined, [], [
    { value: 'unified', label: 'Unified', icon: <UnifiedViewIcon size={16} /> }, { value: 'split', label: 'Split', icon: <SplitViewIcon size={16} /> }]);
  const sidebar: Group = { label: 'Sidebar', rows: [
    ...own('appearance', 'Layout', ['leftOpen']),
    segments('sidebarSort', 'Group threads by', undefined, [['projects', 'Project'], ['recent', 'Recent']]),
    segments('sidebarWidth', 'Width', undefined, [['narrow', 'Narrow'], ['regular', 'Regular'], ['wide', 'Wide']]),
    choice('peek', 'Peek while hidden', undefined, [['edge', 'Edge and button'], ['button', 'Button only'], ['keys', 'Keyboard only']]),
    toggle('sidebarAlerts', 'Alerts while hidden'),
  ] };
  const panes: Group = { label: 'Panes', rows: own('appearance', 'Layout', ['homeRightOpen', 'summaryOpen', 'widths']) };
  const motion = own('appearance', 'Reading', ['motion']);
  const text = own('appearance', 'Reading', ['textSize']);
  const fade = own('appearance', 'Reading', ['fadeReplies']);

  return {
    ...pages,
    general: pages.general.map((item) => item.label === 'Notifications' ? { ...item, rows: [toggle('quiet', 'Do not disturb', 'Holds notifications and sounds on this device.'), ...item.rows ?? []] } : item),
    appearance: preview ? [
      { label: 'Preview', full: true, body: <Sample values={values} /> },
      { ...group('appearance', 'Theme'), rows: [...group('appearance', 'Theme').rows ?? [], ...motion] }, fonts, sidebar, panes,
    ] : [
      group('appearance', 'Theme'), fonts,
      { label: 'Conversation', rows: [...text, width, times, format, work, ...fade, spelling, ...motion] },
      { label: 'Diffs', rows: [diff, wrap] }, sidebar, panes,
    ],
    conversation: preview ? [
      { label: 'Preview', full: true, body: <Sample values={values} /> },
      { label: 'Reading', rows: [...text, width, ...fade] },
      { label: 'Messages', rows: [times, format, spelling] },
      { label: 'Agent work', rows: [work, diff, wrap] },
    ] : [],
    threads: pages.threads.map((item) => item.label !== 'Start with' ? item : { ...item, rows: [...item.rows ?? [],
      segments('runIn', 'Run in', 'A project without Git always runs locally.', [], [
        { value: 'local', label: 'Local', icon: <LaptopIcon size={16} /> }, { value: 'worktree', label: 'New worktree', icon: <WorktreeIcon size={16} /> }])] }),
    instructions: pages.instructions.filter(({ label }) => label !== 'Commit messages'),
    git: git(make, group('instructions', 'Commit messages')),
    editor: [
      add('editor', 'Files', toggle('lineNumbers', 'Line numbers'), segments('tabWidth', 'Tab width', 'In file previews and diffs.', [['2', '2'], ['4', '4'], ['8', '8']])),
      add('editor', 'Terminal', segments('cursorShape', 'Cursor shape', undefined, [['block', 'Block'], ['bar', 'Bar'], ['underline', 'Underline']]),
        toggle('copyOnSelect', 'Copy on select'), toggle('optionMeta', 'Use Option as Meta', 'For shell and editor shortcuts. Option no longer types special characters.')),
    ],
  };
}

const zoom: Record<string, number> = { small: 0.92, default: 1, large: 1.12 };
const widths: Record<string, string> = { standard: '72%', wide: '86%', full: '100%' };
const before = 'const total = subtotal(cart);';
const after = 'const total = subtotal(cart) - discount(cart, code);';

/** A finished turn drawn with the values on this page. */
function Sample({ values }: { values: Values }) {
  const [asked, answered] = values.timeFormat === 'clock' ? ['14:02', '14:03'] : ['6m', '5m'];
  const code = { fontSize: `${values.codeSize}px`, lineHeight: 1.55 };
  const time = (text: string) => <span className={`text-caption tabular-nums text-subtle ${values.times === 'hover' ? 'opacity-0 group-hover/message:opacity-100' : ''}`}>{text}</span>;
  const line = (sign: '-' | '+', text: string) => <code className={`block min-w-0 px-3 py-0.5 font-mono ${values.diffWrap ? 'whitespace-pre-wrap wrap-anywhere' : 'overflow-x-auto whitespace-pre'} ${sign === '+' ? 'bg-positive/10' : 'bg-danger/10'}`} style={code}>
    <span className="sr-only">{sign === '+' ? 'Added: ' : 'Removed: '}</span>{text}</code>;
  return <div role="group" aria-label="Sample conversation" className="px-4 py-4">
    <div className="mx-auto grid grid-cols-[minmax(0,1fr)] gap-4" style={{ maxWidth: widths[values.width], zoom: zoom[values.textSize] }}>
      <div className="group/message grid justify-items-end gap-1"><p className="conversation-message m-0">Add discount codes to the cart total</p>{time(asked!)}</div>
      <div className="group/message grid min-w-0 grid-cols-[minmax(0,1fr)] gap-3">
        <div className="grid min-w-0 gap-2">
          <span className="flex items-center gap-1 text-xs text-muted">Edited 1 file, ran 1 command<ChevronRightIcon size={12} className={values.work === 'open' ? 'rotate-90' : ''} /></span>
          {values.work === 'open' && <div className={card}>
            <span className="flex items-center gap-2 px-3 py-2 text-xs"><FileTypeIcon path="cart.ts" />Edited <span className="text-subtle">src/cart.ts</span></span>
            <div className={`rule-t grid ${values.diffView === 'split' ? 'grid-cols-2' : 'grid-cols-[minmax(0,1fr)]'}`}>{line('-', before)}{line('+', after)}</div>
          </div>}
        </div>
        <div className="markdown-reply"><p>The cart now takes one code per order. An expired code leaves the total as it was.</p>
          <pre className="ui-squircle overflow-x-auto rounded-field bg-raised px-3 py-2 font-mono" style={code}>{`export function discount(cart: Cart, code?: Code) {\n  return code?.active ? cart.subtotal * code.rate : 0;\n}`}</pre></div>
        {time(answered!)}
      </div>
    </div>
  </div>;
}
