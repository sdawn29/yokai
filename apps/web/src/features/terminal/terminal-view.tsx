import { useEffect, useId, useMemo, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { FitAddon } from '@xterm/addon-fit';
import { Terminal } from '@xterm/xterm';
import type { ITheme } from '@xterm/xterm';
import { readableOn, terminalLimits } from '@yokai/workbench-contract';
import type { TerminalOutput, TerminalSlot, Theme } from '@yokai/workbench-contract';
import { ArrowDownIcon, ArrowLeftIcon, ArrowRightIcon, ArrowUpIcon, Button, Notice, RetryIcon } from '@yokai/ui';
import { onPhone, workbenchClient } from '../../platform/client';
import { keyData, terminalKeys, withCtrl } from './keys';
import type { TerminalKey } from './keys';
import { usePreferences, useTheme } from '../../app/preferences';
import { isShortcut, mac, runAction, useHint } from '../shortcuts';
import { takeFocusRequest } from './focus';
import { linkLocalAddresses } from './link-provider';
import { openWithStyles } from './open-with-styles';

/** The Catppuccin Latte colors used for code in light themes. */
const light = {
  cursor: '#dc8a78', selectionBackground: '#acb0be80',
  black: '#5c5f77', red: '#d20f39', green: '#2f7d1f', yellow: '#8f6400', blue: '#1e66f5', magenta: '#a83d8c', cyan: '#04737f', white: '#6c6f85',
  brightBlack: '#6c6f85', brightRed: '#d20f39', brightGreen: '#2f7d1f', brightYellow: '#8f6400', brightBlue: '#1e66f5', brightMagenta: '#a83d8c',
  brightCyan: '#04737f', brightWhite: '#4c4f69',
};

/** The Catppuccin Mocha colors used for code in dark themes. */
const dark = {
  cursor: '#f5e0dc', selectionBackground: '#585b7080',
  black: '#45475a', red: '#f38ba8', green: '#a6e3a1', yellow: '#f9e2af', blue: '#89b4fa', magenta: '#f5c2e7', cyan: '#94e2d5', white: '#bac2de',
  brightBlack: '#6c7086', brightRed: '#f38ba8', brightGreen: '#a6e3a1', brightYellow: '#f9e2af', brightBlue: '#89b4fa', brightMagenta: '#f5c2e7',
  brightCyan: '#94e2d5', brightWhite: '#cdd6f4',
};

/** The palette on the theme's own canvas. The two blacks and the selection are meant to stay near it. */
function terminalTheme({ mode, colors }: Theme): ITheme {
  const { cursor, selectionBackground, black, brightBlack, ...text } = mode === 'dark' ? dark : light;
  const read = Object.fromEntries(Object.entries(text).map(([name, color]) => [name, readableOn(colors.canvas, color, mode)]));
  return { ...read, cursor, selectionBackground, black, brightBlack, background: colors.canvas, foreground: colors.ink, cursorAccent: colors.canvas };
}

const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));
const size = ({ cols, rows }: { cols: number; rows: number }) => ({
  cols: clamp(cols, 2, terminalLimits.maxColumns), rows: clamp(rows, 1, terminalLimits.maxRows),
});

/** A long paste goes in pieces, without splitting a character in two. */
function pieces(data: string) {
  const result: string[] = [];
  for (let start = 0; start < data.length;) {
    let end = Math.min(data.length, start + terminalLimits.input);
    if (end < data.length && /[\uD800-\uDBFF]/.test(data[end - 1]!)) end--;
    result.push(data.slice(start, end));
    start = end;
  }
  return result;
}

const keyNames: Record<TerminalKey, string> = { escape: 'Escape', tab: 'Tab', left: 'Left arrow', up: 'Up arrow', down: 'Down arrow', right: 'Right arrow' };
const keyFaces: Record<TerminalKey, ReactNode> = { escape: 'Esc', tab: 'Tab', left: <ArrowLeftIcon size={16} />, up: <ArrowUpIcon size={16} />,
  down: <ArrowDownIcon size={16} />, right: <ArrowRightIcon size={16} /> };

/** One shell of a thread. The shell lives in the desktop process, so leaving this view does not end it. */
export function TerminalView({ sessionId, slot, label = 'Terminal', onOpenPage }: {
  sessionId: string; slot: TerminalSlot; label?: string;
  /** Opens an address of this computer beside the chat. */
  onOpenPage?(url: string): void;
}) {
  const openPage = useRef(onOpenPage);
  openPage.current = onOpenPage;
  const host = useRef<HTMLDivElement>(null);
  const restart = useRef(false);
  const [run, setRun] = useState(0);
  const [exit, setExit] = useState<number>();
  const [error, setError] = useState<string>();
  const hint = useHint('side.terminal').text;
  const describedBy = useId();
  // Ctrl stays down until the next character, as there is no way to hold two keys on a phone.
  const [ctrl, setCtrl] = useState(false);
  const ctrlDown = useRef(false);
  ctrlDown.current = ctrl;
  const { terminalFontSize: fontSize, terminalScrollback: scrollback, terminalBlink: cursorBlink } = usePreferences();
  const appTheme = useTheme();
  const theme = useMemo(() => terminalTheme(appTheme), [appTheme]);
  const shell = useRef<{ terminal: Terminal; fit: FitAddon }>(undefined);
  const options = useRef({ theme, fontSize, scrollback, cursorBlink });
  options.current = { theme, fontSize, scrollback, cursorBlink };
  // A change in Settings shows in the open terminal without starting its view again.
  useEffect(() => {
    const open = shell.current;
    if (!open) return;
    Object.assign(open.terminal.options, { theme, fontSize, scrollback, cursorBlink });
    open.fit.fit();
  }, [theme, fontSize, scrollback, cursorBlink]);

  useEffect(() => {
    const element = host.current!;
    const target = { sessionId, slot };
    const terminals = workbenchClient.terminals;
    const terminal = new Terminal({
      ...options.current, lineHeight: 1.25,
      // Prompts such as starship draw symbols from a Nerd Font. Per glyph, the browser falls through to one when installed,
      // so the names go before the generic family. Bundling one is a separate decision.
      fontFamily: (getComputedStyle(document.documentElement).getPropertyValue('--font-mono') || 'monospace')
        .replace(/,?\s*monospace\s*$/, ", 'Symbols Nerd Font Mono', 'JetBrainsMono Nerd Font Mono', 'MesloLGS NF', monospace"),
      // A link in the output can say one thing and lead to another, so none of those open.
      linkHandler: { activate: () => {} },
    });
    const fit = new FitAddon();
    terminal.loadAddon(fit);
    const links = linkLocalAddresses(terminal, () => openPage.current);
    const removeStyles = openWithStyles(terminal, element);
    fit.fit();
    shell.current = { terminal, fit };
    setExit(undefined);
    setError(undefined);

    terminal.attachCustomKeyEventHandler((event) => {
      // The terminal's own key leaves the terminal, so the keyboard is never held here.
      if (isShortcut('side.terminal', event)) return false;
      if (mac) return !event.metaKey;
      if (!event.ctrlKey) return true;
      // Elsewhere, Ctrl belongs to the shell. Shift with it copies and pastes.
      event.stopPropagation();
      if (event.shiftKey && (event.code === 'KeyC' || event.code === 'KeyV')) {
        if (event.code === 'KeyC') {
          event.preventDefault();
          if (event.type === 'keydown') document.execCommand('copy');
        }
        return false;
      }
      return true;
    });

    let live = true;
    let last: number | undefined;
    let replaying = false;
    const early: TerminalOutput[] = [];
    const show = (event: TerminalOutput) => {
      if (event.sequence <= last!) return;
      last = event.sequence;
      if (event.data) terminal.write(event.data);
      if (event.exit) setExit(event.exit.code);
    };
    const unsubscribe = terminals.subscribe((event) => {
      if (event.sessionId !== sessionId || event.slot !== slot) return;
      if (last === undefined) early.push(event);
      else show(event);
    });
    const restarting = restart.current;
    restart.current = false;
    void terminals.open({ ...target, ...size(terminal), ...(restarting ? { restart: true } : {}) }).then((state) => {
      if (!live) return;
      // Old output can hold questions for the terminal; answering them again would type into the shell.
      replaying = true;
      terminal.write(state.data, () => { replaying = false; });
      last = state.sequence;
      if (state.exit) setExit(state.exit.code);
      early.forEach(show);
      if (takeFocusRequest()) terminal.focus();
    }, (cause: unknown) => {
      if (live) setError(cause instanceof Error ? cause.message : 'Could not open the terminal.');
    });

    const input = terminal.onData((data) => {
      if (replaying) return;
      let typed = data;
      if (ctrlDown.current) {
        typed = withCtrl(data);
        ctrlDown.current = false;
        setCtrl(false);
      }
      for (const piece of pieces(typed)) void terminals.write({ ...target, data: piece }).catch(() => {});
    });
    const resized = terminal.onResize((next) => { void terminals.resize({ ...target, ...size(next) }).catch(() => {}); });
    // Hidden, it has no size, and must not tell the shell so.
    const observer = new ResizeObserver(() => { if (element.clientWidth) fit.fit(); });
    observer.observe(element);

    return () => {
      live = false;
      unsubscribe();
      observer.disconnect();
      links.dispose();
      input.dispose();
      resized.dispose();
      shell.current = undefined;
      terminal.dispose();
      removeStyles();
    };
  }, [sessionId, slot, run]);

  return <section aria-label={label} aria-describedby={describedBy} data-terminal={slot} className="flex h-full min-w-0 flex-col bg-canvas"
    onKeyDown={(event) => {
      // Pressed inside the terminal, its key goes back to the message box.
      if (!isShortcut('side.terminal', event.nativeEvent)) return;
      event.preventDefault();
      event.stopPropagation();
      runAction('composer.focus');
    }}>
    <p id={describedBy} className="sr-only">{hint ? `${hint} returns to the message box.` : ''}</p>
    {error && <Notice form="strip">{error}</Notice>}
    <div className={`min-h-0 flex-1 overflow-hidden py-1 ps-2 ${error ? 'hidden' : ''}`}>
      <div ref={host} className="size-full" />
    </div>
    {onPhone() && <div role="group" aria-label="Terminal keys" className="phone-keys"
      // Taking the focus would put the phone's keyboard away.
      onPointerDown={(event) => event.preventDefault()}>
      {(['escape', 'tab', 'ctrl', ...terminalKeys.slice(2)] as const).map((key) => <Button key={key} variant="secondary"
        className={`min-h-11 min-w-0 px-0 ${key === 'ctrl' && ctrl ? 'bg-selected!' : ''}`}
        aria-label={key === 'ctrl' ? 'Control' : keyNames[key]} aria-pressed={key === 'ctrl' ? ctrl : undefined}
        onClick={() => {
          if (key === 'ctrl') return setCtrl((down) => !down);
          const terminal = shell.current?.terminal;
          terminal?.input(keyData(key, terminal.modes.applicationCursorKeysMode));
        }}>{key === 'ctrl' ? 'Ctrl' : keyFaces[key]}</Button>)}
    </div>}
    {exit !== undefined && <div className="rule-t flex shrink-0 items-center justify-between gap-2 px-3 py-2">
      <p role="status" className="text-xs text-muted">The shell exited{exit ? ` with code ${exit}` : ''}.</p>
      <Button variant="secondary" onClick={() => { restart.current = true; setRun((value) => value + 1); }}><RetryIcon size={16} />Restart</Button>
    </div>}
  </section>;
}
