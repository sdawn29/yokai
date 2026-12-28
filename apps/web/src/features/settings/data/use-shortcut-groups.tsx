import { useState } from 'react';
import type { KeyboardEvent } from 'react';
import { Button, Keycaps, Notice } from '@yokai/ui';
import { actionList } from '../../shortcuts/actions';
import type { ActionId } from '../../shortcuts/actions';
import { chordFrom, formatChord, isReserved } from '../../shortcuts/chords';
import type { Chord } from '../../shortcuts/chords';
import { actionWith, chordOf, useShortcuts } from '../../shortcuts/store';
import { mac } from '../../shortcuts/use-shortcut';
import type { SettingGroup, SettingRow } from '../components/rows';

/** Keys that depend on what has focus, so they stay as they are. */
const fixed = [
  { label: 'Allow once, while an approval has focus', keys: formatChord('mod+enter', mac) },
  { label: 'Deny, while an approval has focus', keys: 'Esc' },
  { label: 'Close Summary or leave full view', keys: 'Esc' },
  { label: 'Close the focused right sidebar tab', keys: 'Delete' },
];

const groups = [...new Set(actionList.map(({ group }) => group))];

/** Every action with its key, which is changed where it is shown. Search finds one by its name or its key. */
export function useShortcutGroups(): SettingGroup[] {
  const { overrides, assign, clear, reset } = useShortcuts();
  const [recording, setRecording] = useState<ActionId>();
  // What stopped the last key from being set. One with a chord can still be moved here.
  const [notice, setNotice] = useState<{ id: ActionId; text: string; chord?: Chord }>();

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

  function row(id: ActionId, label: string): SettingRow {
    const chord = chordOf(id, overrides);
    const keys = chord && formatChord(chord, mac);
    return {
      id, label, words: `${keys ?? ''} ${chord ?? ''}`,
      reset: overrides[id] === undefined ? undefined : () => { setNotice(undefined); reset(id); },
      resetLabel: 'Reset shortcut for ' + label,
      control: <Button variant="ghost" className="-me-1 min-w-16 justify-end px-1! py-0!" data-shortcut={id}
        aria-label={`Change shortcut for ${label}, ${keys ?? 'not set'}`}
        onClick={() => { setNotice(undefined); setRecording(id); }} onBlur={() => setRecording((current) => current === id ? undefined : current)}
        onKeyDown={recording === id ? (event) => record(id, event) : undefined}>
        {recording === id ? <span className="text-xs text-muted">Press keys</span> : keys ? <Keycaps size="md" keys={keys} />
          : <span className="text-xs text-subtle">Not set</span>}
      </Button>,
      below: notice?.id === id && <div className="flex flex-wrap items-center gap-2">
        <Notice form="line" tone="caution" role="alert" className="me-auto">{notice.text}</Notice>
        {notice.chord && <>
          <Button variant="secondary" onClick={() => setNotice(undefined)}>Cancel</Button>
          <Button variant="secondary" onClick={() => { assign(id, notice.chord!); setNotice(undefined); }}>Move it here</Button>
        </>}
      </div>,
    };
  }

  return [
    ...groups.map((group) => ({ label: group, tight: true, rows: actionList.filter((action) => action.group === group).map(({ id, label }) => row(id, label)) })),
    { label: 'Fixed', tight: true, rows: fixed.map(({ label, keys }) => ({ id: label, label, words: keys, control: <Keycaps size="md" keys={keys} /> })) },
  ];
}
