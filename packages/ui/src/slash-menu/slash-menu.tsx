import { Keycaps } from '../keycaps/keycaps';
import { createContext, useContext, useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { ComponentProps, ReactNode } from 'react';
import {
  TriggerMenu, TriggerMenuContent, TriggerMenuEmpty, TriggerMenuGroup, TriggerMenuGroupLabel,
  TriggerMenuItem, TriggerMenuItemIcon, TriggerMenuList, TriggerMenuStatus,
  createTriggerMenuController,
} from '@ui-sdk/react/trigger-menu';
import type { TriggerMenuController } from '@ui-sdk/react/trigger-menu';
import { TokenInput, TokenInputEditor, TokenInputToken, fromText, toText } from '@ui-sdk/react/token-input';
import type { TokenCodec, TokenInputValue } from '@ui-sdk/react/token-input';
import { FileTypeIcon } from '../file-icons';
import { PlainButton } from '../button/plain-button';
import { FileMention } from '../file-mention';
import { CheckIcon, ChevronRightIcon } from '../icons';

export interface SlashMenuItem {
  /** Unique across groups, since two sources can offer the same name. */
  id: string;
  /** What is typed: `/name`. Search matches it. */
  name: string;
  /** Shown instead of the name in the short list, like "New thread" for `new`. */
  title?: string;
  description?: string;
  source?: string;
  icon: ReactNode;
  shortcut?: string;
  /** The setting's current value, at the end of the row. */
  current?: string;
  /** Opens beside the row while it is highlighted. Only built then, so it may look things up. */
  card?: ReactNode;
  /** A row that has no action of its own: choosing it lists the group with this label in full. */
  browse?: string;
  /** Takes the typed command out of the draft and runs this. Without it, `/name ` is inserted. */
  run?(): void;
}

export interface SlashMenuGroup {
  label?: string;
  items: SlashMenuItem[];
}

export interface SlashMenuChoice {
  id: string;
  name: string;
  description?: string;
  /** A heading shown above the first choice of each run of the same group. */
  group?: string;
  /** Marks the current choice. */
  selected?: boolean;
  /** Without it, `/name ` is inserted. */
  run?(): void;
}

/** The message being written, kept as text. The codec says which parts of it are shown as files. */
export interface SlashMenuField {
  value: string;
  onChange(value: string): void;
  codec: TokenCodec;
  limit: number;
}

/** What `@` offers. Without it, `@` is only a character. */
export interface SlashMenuFiles {
  entries: { path: string; name: string; folder: string }[];
  /** Shown while there is nothing to choose. */
  status: string;
  /** What follows the `@`, or nothing while no `@` is being typed. */
  onQuery(query: string | undefined): void;
}

/** The text of the field as chips and prose, read again only when the text is changed from outside. */
function useTokens({ value, onChange, codec, limit }: SlashMenuField) {
  const read = (text: string) => ({ given: text, text, tokens: fromText(text, codec) });
  const [state, setState] = useState(() => read(value));
  if (value !== state.given) setState(value === state.text ? { ...state, given: value } : read(value));
  return {
    tokens: state.tokens,
    change(tokens: TokenInputValue, cancel: () => void) {
      const text = toText(tokens, codec);
      if (text.length > limit && text.length > state.text.length) return cancel();
      setState((current) => ({ ...current, text, tokens }));
      onChange(text);
    },
  };
}

type Pick1 = Pick<SlashMenuChoice, 'name' | 'run'>;

interface CardNav {
  /** The keyboard is in the card, which then owns the arrow keys. */
  inCard: boolean;
  active: number;
  /** The choices of the card now showing, for the keyboard. */
  entry: { current: { choices: readonly SlashMenuChoice[] } | null };
  leave(): void;
}

const Choose = createContext<(choice: Pick1) => void>(() => {});
const Nav = createContext<CardNav>({ inCard: false, active: 0, entry: { current: null }, leave() {} });

/** The content of a card that lists commands to pick, with an optional pane that describes the one under the pointer or key. */
export function SlashMenuChoices({ choices, detail, footer }: {
  choices: readonly SlashMenuChoice[];
  /** Fills the pane beside the list for the choice under the pointer or the keyboard. */
  detail?(choice: SlashMenuChoice): ReactNode;
  /** A line under the list. */
  footer?: ReactNode;
}) {
  const choose = useContext(Choose);
  const nav = useContext(Nav);
  const [pointed, setPointed] = useState<SlashMenuChoice>();
  const list = useRef<HTMLDivElement>(null);
  const showing = nav.inCard ? choices[nav.active] : pointed;
  const mine = useRef<{ choices: readonly SlashMenuChoice[] } | null>(null);
  useLayoutEffect(() => { mine.current = { choices }; nav.entry.current = mine.current; });
  const leaving = useRef(nav.leave);
  leaving.current = nav.leave;
  const { entry } = nav;
  // A card that replaces this one has already registered itself by the time this cleanup runs.
  useEffect(() => () => { if (entry.current === mine.current) { entry.current = null; leaving.current(); } }, [entry]);
  useEffect(() => {
    if (nav.inCard) list.current?.querySelector('[data-active]')?.scrollIntoView({ block: 'nearest' });
  }, [nav.inCard, nav.active]);
  return <div className="flex max-h-80">
    <div className="flex w-56 shrink-0 flex-col" onPointerLeave={() => setPointed(undefined)}>
      <div ref={list} className="flex min-h-0 flex-1 flex-col gap-0.5 overflow-y-auto">
        {choices.map((choice, index) => <div key={choice.id} className="contents">
          {choice.group && choice.group !== choices[index - 1]?.group &&
            <div className="px-2 pt-2 pb-1 text-caption font-semibold text-subtle">{choice.group}</div>}
          <PlainButton tabIndex={-1} data-active={nav.inCard && nav.active === index ? '' : undefined}
            onPointerEnter={() => setPointed(choice)}
            onPointerDown={(event) => { event.preventDefault(); event.stopPropagation(); }}
            onClick={(event) => { event.stopPropagation(); choose(choice); }}
            className={'ui-control flex min-h-8 w-full cursor-pointer items-center gap-2 rounded-field border-0 px-2 text-start text-ui text-ink hover:bg-raised ' + (showing?.id === choice.id ? 'bg-raised' : 'bg-transparent')}>
            <span className="min-w-0 flex-1 truncate">{choice.name}</span>
            {choice.selected && <CheckIcon size={16} />}
          </PlainButton>
        </div>)}
      </div>
      {footer && <div className="rule-t mt-1 px-2 py-2 text-caption text-subtle">{footer}</div>}
    </div>
    {/* Its own card beside this one: the nearest positioned ancestor is the card, whose edge it sits against. */}
    {detail && showing && <div className="ui-slash-detail absolute top-0 inset-s-[calc(100%+2px)] w-56 rounded-field border border-solid border-edge p-3 text-start shadow-lg">{detail(showing)}</div>}
  </div>;
}

/** Lists commands in a short menu, with cards beside it, and in full once something is typed. Put a `SlashMenuInput` inside. */
export function SlashMenu({ field, files, groups, overview, anchor, status, onOpenChange, children }: {
  field: SlashMenuField;
  files?: SlashMenuFiles;
  /** Every command, grouped. Shown once something is typed. */
  groups: SlashMenuGroup[];
  /** The short list shown first. Without it, `groups` is shown. */
  overview?: SlashMenuGroup[];
  anchor: Element | null;
  /** Shown above the commands, for sources still loading or unavailable. */
  status?: ReactNode;
  onOpenChange?(open: boolean): void;
  children: ReactNode;
}) {
  const [controller] = useState<TriggerMenuController>(createTriggerMenuController);
  const [trigger, setTrigger] = useState<string | null>('/');
  const [query, setQuery] = useState('');
  const [browse, setBrowse] = useState<string>();
  const keep = useRef(false);
  const [card, setCard] = useState({ inCard: false, active: 0 });
  const cardRef = useRef(card);
  cardRef.current = card;
  const entry = useRef<{ choices: readonly SlashMenuChoice[] } | null>(null);
  const [announcement, setAnnouncement] = useState('');
  const leave = () => { if (cardRef.current.inCard) setCard({ inCard: false, active: 0 }); setAnnouncement(''); };
  const nav: CardNav = { ...card, entry, leave };
  const listed = Boolean(query) || browse !== undefined || !overview;
  const shown = listed ? (browse ? groups.filter(({ label }) => label === browse) : groups) : overview;
  const everything = [...groups, ...(overview ?? [])].flatMap(({ items }) => items);

  function choose({ name, run }: Pick1) {
    controller.insert(run ? '' : `/${name} `);
    controller.close();
    run?.();
  }

  // Focus stays in the field, so Right steps into the highlighted row's card and the arrows then move inside it.
  function handleKey(event: KeyboardEvent) {
    const input = event.target instanceof Element && event.target.closest('.ui-message-field');
    if (!input || event.defaultPrevented || !controller.isOpen() || event.isComposing) return;
    const choices = entry.current?.choices;
    const stop = () => { event.preventDefault(); event.stopPropagation(); };
    const move = (active: number) => {
      stop();
      setCard({ inCard: true, active });
      const target = choices?.[active];
      if (target) setAnnouncement(`${target.name}${target.selected ? ', selected' : ''}, ${active + 1} of ${choices.length}`);
    };
    if (!cardRef.current.inCard) {
      const selection = window.getSelection();
      const after = selection?.rangeCount ? selection.getRangeAt(0).cloneRange() : undefined;
      after?.setEnd(input, input.childNodes.length);
      const atEnd = Boolean(after && selection?.isCollapsed && !after.toString().replaceAll('\u200b', '').trim());
      if (event.key === 'ArrowRight' && choices?.length && atEnd && !event.shiftKey && !event.altKey && !event.metaKey && !event.ctrlKey) {
        move(Math.max(0, choices.findIndex(({ selected }) => selected)));
      }
      return;
    }
    const { active } = cardRef.current;
    const last = (choices?.length ?? 1) - 1;
    if (event.key === 'ArrowDown') move(Math.min(active + 1, last));
    else if (event.key === 'ArrowUp') move(Math.max(active - 1, 0));
    else if (event.key === 'Home') move(0);
    else if (event.key === 'End') move(last);
    else if (event.key === 'ArrowLeft' || event.key === 'Escape') { stop(); leave(); }
    else if ((event.key === 'Enter' || event.key === 'Tab') && choices?.[active]) { stop(); choose(choices[active]!); leave(); }
    else if (!['Shift', 'Control', 'Alt', 'Meta'].includes(event.key)) leave();
  }

  // The menu listens on the document while the event goes down, so only the window hears a key before it.
  const latestKey = useRef(handleKey);
  useLayoutEffect(() => { latestKey.current = handleKey; });
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => latestKey.current(event);
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, []);

  const message = useTokens(field);
  const [open, setOpen] = useState(false);
  // Told as open only while there is something to choose, so Enter still sends after an `@` that names no file.
  const choosing = open && (trigger !== '@' || Boolean(files?.entries.length));
  useEffect(() => onOpenChange?.(choosing), [choosing, onOpenChange]);
  return <TokenInput value={message.tokens} onValueChange={(value, details) => message.change(value, () => details.cancel())}
    codec={field.codec} tokenDeletion="select" submitShortcut="mod+enter" onSubmit={() => {}}
    renderToken={(token) => <TokenInputToken title={token.value} className="ui-mention">
      <FileMention path={token.value} name={token.label} />
    </TokenInputToken>}>
  <TriggerMenu controller={controller} triggers={[
    { char: '/', boundary: 'word', insert: (item) => `/${item.label} ` },
    ...(files ? [{ char: '@', boundary: 'word' as const, type: 'file' }] : []),
  ]}
    onQueryChange={(next, details) => {
      setTrigger(details.trigger);
      if (details.trigger === '@') files?.onQuery(next);
      else setQuery(next);
    }}
    onOpenChange={(open, details) => {
      if (open) setTrigger(details.trigger ?? '/');
      if (details.trigger === '@') files?.onQuery(open ? '' : undefined);
      if (!open && !keep.current) setBrowse(undefined);
      if (!open) leave();
      setOpen(open);
    }}
    onSelect={(id, details) => {
      // A file becomes a chip, which the menu does by itself.
      if (trigger === '@') return;
      const item = everything.find((candidate) => candidate.id === id);
      if (!item) return;
      if (item.browse) {
        details.preventDefault();
        keep.current = true;
        setBrowse(item.browse);
        // The menu closes on any choice, so it is opened again on the full list.
        setTimeout(() => { keep.current = false; void controller.open({ trigger: '/' }); }, 30);
        return;
      }
      if (!item.run) return;
      details.preventDefault();
      details.insert('');
      item.run();
    }}>
    {children}
    <TriggerMenuStatus className="sr-only" />
    <div role="status" className="sr-only">{announcement}</div>
    {trigger === '@' ? <TriggerMenuContent side="top" align="center" sideOffset={-1} anchor={anchor ?? undefined}
      className="ui-slash-menu ui-mention-menu" style={{ width: Math.max(0, ((anchor as HTMLElement | null | undefined)?.offsetWidth ?? 640) - 32) }}>
      <TriggerMenuEmpty className="px-3 py-2 text-xs text-muted empty:hidden">{files?.status}</TriggerMenuEmpty>
      <TriggerMenuList className="ui-slash-list">
        {files?.entries.map((file) => <TriggerMenuItem key={file.path} value={file.path} label={file.name}
          keywords={[file.path, file.folder]} className="ui-slash-row">
          <TriggerMenuItemIcon><FileTypeIcon path={file.path} /></TriggerMenuItemIcon>
          <span className="flex min-w-0 flex-1 items-baseline gap-2 text-xs">
            <span className="max-w-[45%] shrink-0 truncate font-medium">{file.name}</span>
            <span className="min-w-0 flex-1 truncate text-subtle">{file.folder}</span>
          </span>
        </TriggerMenuItem>)}
      </TriggerMenuList>
    </TriggerMenuContent> : <TriggerMenuContent side="top" align="start" sideOffset={6} anchor={anchor ?? undefined} className="ui-slash-menu">
      {status && <div className="px-3 py-2 text-caption text-subtle">{status}</div>}
      <TriggerMenuEmpty className="px-3 py-2 text-ui text-muted empty:hidden">No matching command</TriggerMenuEmpty>
      <Choose.Provider value={choose}><Nav.Provider value={nav}>
        <TriggerMenuList className="ui-slash-list">
          {shown.map((group, index) => group.items.length > 0 && <TriggerMenuGroup key={group.label ?? index}>
            {index > 0 && !listed && <div aria-hidden="true" className="rule-t my-1" />}
            {group.label && <TriggerMenuGroupLabel className="px-3 pt-2 pb-1 text-caption font-semibold text-subtle">{group.label}</TriggerMenuGroupLabel>}
            {group.items.map((item) => <TriggerMenuItem key={item.id} value={item.id} label={item.name}
              keywords={item.description ? [item.description] : undefined} className="ui-slash-row">
              {({ highlighted }) => <>
                <TriggerMenuItemIcon>{item.icon}</TriggerMenuItemIcon>
                {listed ? <span className="flex min-w-0 flex-1 items-baseline gap-2">
                  <span className="shrink-0">{item.name}</span>
                  {item.description && <span className="min-w-0 truncate text-xs text-subtle">{item.description}</span>}
                </span> : <span className="min-w-0 flex-1 truncate">{item.title ?? item.name}</span>}
                {listed && item.source && <span className="ms-auto shrink-0 truncate ps-2 text-xs text-subtle">{item.source}</span>}
                {(listed || !item.current) && item.shortcut ? <Keycaps keys={item.shortcut} />
                  : !listed && item.current && <span aria-hidden="true" className="shrink-0 text-caption text-subtle">{item.current}</span>}
                {!listed && item.card && <ChevronRightIcon size={12} />}
                {!listed && highlighted && item.card && <div aria-hidden="true" className="ui-slash-card flex-col rounded-field border border-solid border-edge p-1 text-start shadow-lg">
                  {item.card}
                </div>}
              </>}
            </TriggerMenuItem>)}
          </TriggerMenuGroup>)}
        </TriggerMenuList>
      </Nav.Provider></Choose.Provider>
    </TriggerMenuContent>}
  </TriggerMenu>
  </TokenInput>;
}

export function SlashMenuInput({ className, ...props }: ComponentProps<typeof TokenInputEditor>) {
  return <TokenInputEditor {...props}
    className={['ui-input ui-input-embedded ui-focus-delegate ui-message-field block w-full', className].filter(Boolean).join(' ')} />;
}
