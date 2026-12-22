import { useState } from 'react';
import type { KeyboardEvent } from 'react';
import { Button, Keycaps, PageGroup, SearchField, Notice } from '@yokai/ui';
import { actionList } from '../../shortcuts/actions';
import type { ActionId } from '../../shortcuts/actions';
import { chordFrom, formatChord, isReserved } from '../../shortcuts/chords';
import type { Chord } from '../../shortcuts/chords';
import { actionWith, chordOf, useShortcuts } from '../../shortcuts/store';
import { mac } from '../../shortcuts/use-shortcut';

/** Keys that depend on what has focus, so they stay as they are. */
const fixed = [
  { label: 'Allow once, while an approval has focus', keys: formatChord('mod+enter', mac) },
  { label: 'Deny, while an approval has focus', keys: 'Esc' },
  { label: 'Close Summary or leave full view', keys: 'Esc' },
  { label: 'Close the focused right sidebar tab', keys: 'Delete' },
];

const groups = [...new Set(actionList.map(({ group }) => group))];
const row = 'ui-row flex-wrap justify-between gap-x-4 gap-y-2 py-2';

interface Notice { id: ActionId; text: string; chord?: Chord }

export function ShortcutSettings() {
  const { overrides, assign, clear, reset, resetAll } = useShortcuts();
  const [recording, setRecording] = useState<ActionId>();
  const [query, setQuery] = useState('');
  // What stopped the last key from being set. One with a chord can still be moved here.
  const [notice, setNotice] = useState<Notice>();

  const needle = query.trim().toLowerCase();
  const matches = (label: string, chord?: string) => !needle || label.toLowerCase().includes(needle)
    || Boolean(chord && formatChord(chord, mac).toLowerCase().includes(needle)) || Boolean(chord && chord.includes(needle));

  function start(id: ActionId) {
    setNotice(undefined);
    setRecording(id);
  }

  function record(id: ActionId, event: KeyboardEvent) {
    if (event.key === 'Tab') return setRecording(undefined);
    // The key is being read, so it must not also run its action.
    event.preventDefault();
    event.stopPropagation();
    if (event.repeat || ['Shift', 'Control', 'Alt', 'Meta'].includes(event.key)) return;
    const bare = !event.metaKey && !event.ctrlKey && !event.altKey && !event.shiftKey;
    if (bare && event.key === 'Escape') return setRecording(undefined);
    if (bare && (event.key === 'Backspace' || event.key === 'Delete')) {
      clear(id);
      return setRecording(undefined);
    }
    const chord = chordFrom(event.nativeEvent, mac, id);
    if (!chord) return setNotice({ id, text: `Hold ${mac ? '⌘, ⌃ or ⌥' : 'Ctrl or Alt'} with another key.` });
    setRecording(undefined);
    if (isReserved(chord)) return setNotice({ id, text: `${formatChord(chord, mac)} is kept for the system.` });
    const holder = actionWith(chord, overrides, id);
    if (holder) return setNotice({ id, chord, text: `${formatChord(chord, mac)} is used by ${holder.label}.` });
    setNotice(undefined);
    assign(id, chord);
  }

  return <>
    <div className="flex flex-wrap items-center justify-between gap-2">
      <SearchField page className="min-w-48 flex-1" label="Search shortcuts" value={query} onChange={(event) => setQuery(event.currentTarget.value)} />
      <Button variant="secondary" disabled={Object.keys(overrides).length === 0}
        onClick={() => { setNotice(undefined); resetAll(); }}>Reset all</Button>
    </div>
    <p className="text-xs text-muted">Select a key to change it. Press Escape to cancel or Delete to remove it.</p>
    {groups.map((group) => ({ group, actions: actionList.filter((action) => action.group === group && matches(action.label, chordOf(action.id, overrides))) }))
      .filter(({ actions }) => actions.length > 0).map(({ group, actions }) => <PageGroup key={group} label={group} id={'shortcuts-' + group.replaceAll(' ', '-').toLowerCase()}>
      <ul className="ui-list" role="list">
        {actions.map(({ id, label }) => {
          const chord = chordOf(id, overrides);
          return <li key={id} className={recording === id ? row + ' bg-selected' : row}>
            <span className="min-w-0 flex-1 basis-40 text-ui">{label}</span>
            <div className="flex items-center gap-1">
              {overrides[id] !== undefined && <Button aria-label={'Reset shortcut for ' + label} className="text-xs text-muted"
                onClick={() => { setNotice(undefined); reset(id); }}>Reset</Button>}
              <Button variant="ghost" className="min-w-16 justify-end px-1 font-sans text-xs" data-shortcut={id}
                aria-label={`Change shortcut for ${label}, ${chord ? formatChord(chord, mac) : 'not set'}`}
                onClick={() => start(id)} onBlur={() => setRecording((current) => current === id ? undefined : current)}
                onKeyDown={recording === id ? (event) => record(id, event) : undefined}>
                {recording === id ? <span className="text-muted">Press keys</span> : chord ? <Keycaps size="md" keys={formatChord(chord, mac)} /> : <span className="text-subtle">Not set</span>}
              </Button>
            </div>
            {notice?.id === id && <div className="flex basis-full flex-wrap items-center justify-end gap-2">
              <Notice form="line" tone="caution" role="alert">{notice.text}</Notice>
              {notice.chord && <>
                <Button variant="secondary" onClick={() => setNotice(undefined)}>Cancel</Button>
                <Button variant="secondary" onClick={() => { assign(id, notice.chord!); setNotice(undefined); }}>Move it here</Button>
              </>}
            </div>}
          </li>;
        })}
      </ul>
    </PageGroup>)}
    {fixed.some(({ label, keys }) => matches(label, keys)) && <PageGroup label="Fixed" id="shortcuts-fixed">
      <ul className="ui-list" role="list">
        {fixed.filter(({ label, keys }) => matches(label, keys)).map(({ label, keys }) => <li key={label} className={row}>
          <span className="min-w-0 flex-1 basis-40 text-ui">{label}</span>
          <Keycaps size="md" keys={keys} />
        </li>)}
      </ul>
    </PageGroup>}
  </>;
}
