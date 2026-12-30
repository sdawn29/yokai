import { createContext, useContext, useEffect, useId, useRef } from 'react';
import { Button, ExportIcon } from '../../src';
import claude from '../../../../apps/web/src/features/sessions/assets/claude.svg';
import codex from '../../../../apps/web/src/features/sessions/assets/codex.svg';
import cursor from '../../../../apps/web/src/features/sessions/assets/cursor-cube.svg';
import grok from '../../../../apps/web/src/features/sessions/assets/grok.svg';
import approvalDark from './shots/approval-dark.webp';
import approvalLight from './shots/approval-light.webp';
import changesDark from './shots/changes-dark.webp';
import changesLight from './shots/changes-light.webp';
import newDark from './shots/new-dark.webp';
import newLight from './shots/new-light.webp';

export type Theme = 'dark' | 'light';
export type Visitor = 'mac' | 'other' | 'unknown';
export const Stage = createContext<{ theme: Theme; visitor: Visitor }>({ theme: 'dark', visitor: 'mac' });

export const repository = 'https://github.com/sdawn29/yokai';
export const guide = `${repository}/blob/main/docs/user/README.md`;
/** What the site's build would read from the newest published release. */
const release = { version: '0.1.0', size: '163 MB', file: `${repository}/releases/download/v0.1.0/Yokai-0.1.0-arm64.dmg` };

export const agents = [
  { name: 'Claude Code', mark: claude, tint: '' }, { name: 'Codex', mark: codex, tint: 'logo-dark' },
  { name: 'Grok Build', mark: grok, tint: 'logo-light' }, { name: 'Cursor', mark: cursor, tint: 'logo-light' },
] as const;

const shots = {
  new: { dark: newDark, light: newLight, alt: 'A new thread in Yokai, with a box to describe a task' },
  approval: { dark: approvalDark, light: approvalLight, alt: 'Claude Code asking to edit a file, with the changed lines and buttons to deny or allow' },
  changes: { dark: changesDark, light: changesLight, alt: 'A finished reply in Yokai, with the changed lines and a commit button beside it' },
};
export type ShotName = keyof typeof shots;

/** A real window. `crop` is the part to show, as fractions of the picture: its left, top and width. */
export function Shot({ name, crop, className = '' }: { name: ShotName; crop?: [number, number, number]; className?: string }) {
  const { theme } = useContext(Stage);
  const shot = shots[name];
  const [x, y, width] = crop ?? [0, 0, 1];
  return <div className={`shot ${className}`}>
    <img src={shot[theme]} alt={shot.alt} width={2040} height={1275}
      style={crop && { position: 'absolute', width: `${100 / width}%`, translate: `${-x * 100}% ${-y * 100}%` }} />
  </div>;
}

export type Mood = 'rest' | 'working' | 'needs' | 'done' | 'asleep';
const body = 'M12 2C20 2 22 4 22 12S20 22 12 22 2 20 2 12 4 2 12 2Z';

/** The Yokai face. Changing its mood closes one pair of eyes and opens the next, like a blink. */
export function Face({ mood = 'rest', watch = false, className = '' }: { mood?: Mood; watch?: boolean; className?: string }) {
  const mask = useId();
  const face = useRef<SVGSVGElement>(null);
  const eyes = useRef<SVGGElement>(null);
  useEffect(() => {
    if (!watch) return;
    const still = window.matchMedia('(prefers-reduced-motion: reduce)');
    const look = ({ clientX, clientY }: PointerEvent) => {
      const box = face.current?.getBoundingClientRect();
      if (!box || !eyes.current || still.matches) return;
      const [x, y] = [clientX - box.left - box.width / 2, clientY - box.top - box.height / 2];
      const length = Math.hypot(x, y) || 1;
      const strength = Math.min(1, length / 240) / length;
      eyes.current.style.transform = `translate(${x * strength * 2.4}px, ${y * strength * 2}px)`;
    };
    window.addEventListener('pointermove', look);
    return () => window.removeEventListener('pointermove', look);
  }, [watch]);
  const pair = (name: Mood, ry: number, rx: number) => <g className="eyes" data-on={mood === name || undefined}>
    <g className={name === 'working' ? 'eyes-look' : name === 'rest' ? 'eyes-blink' : undefined}>
      <ellipse cx="9" cy="11.5" rx={rx} ry={ry} /><ellipse cx="15" cy="11.5" rx={rx} ry={ry} />
    </g></g>;
  return <svg ref={face} viewBox="1 1 22 22" aria-hidden="true" focusable="false" className={`shrink-0 text-ink ${className}`}>
    <mask id={mask}>
      <rect width="24" height="24" fill="white" />
      <g ref={eyes} className="gaze" fill="black">
        {pair('rest', 2.8, 1.4)}{pair('working', 2.8, 1.4)}{pair('needs', 3.4, 1.6)}
        <g className="eyes" data-on={mood === 'done' || undefined} fill="none" stroke="black" strokeWidth="1.05" strokeLinecap="round">
          <path d="M7.4 12.2Q9 10 10.6 12.2M13.4 12.2Q15 10 16.6 12.2" /></g>
        <g className="eyes" data-on={mood === 'asleep' || undefined} fill="none" stroke="black" strokeWidth="1.05" strokeLinecap="round">
          <path d="M7.4 11.8H10.6M13.4 11.8H16.6" /></g>
      </g>
    </mask>
    <path mask={`url(#${mask})`} fill="currentColor" d={body} />
  </svg>;
}

export function Wordmark() {
  return <span className="inline-flex items-center gap-2"><Face className="size-5" /><span className="display text-heading leading-none">yokai</span></span>;
}

export function Agent({ name, mark, tint, size = 16 }: (typeof agents)[number] & { size?: number }) {
  return <span className="inline-flex items-center gap-2 whitespace-nowrap"><img src={mark} alt="" width={size} height={size} className={tint} style={{ width: size, height: size }} />{name}</span>;
}

export function DownloadButton({ large = false }: { large?: boolean }) {
  const { visitor } = useContext(Stage);
  return <Button variant="primary" className={large ? 'no-underline! min-h-11! rounded-field! px-6! text-sm!' : 'no-underline!'}
    render={<a href={visitor === 'unknown' ? `${repository}/releases/latest` : release.file} />}><ExportIcon />{large ? 'Download for Mac' : 'Download'}</Button>;
}

/** Version and size, or the plain requirement when there is no version to name. */
export function ReleaseLine() {
  const { visitor } = useContext(Stage);
  if (visitor === 'other') return <>Yokai opens only on a Mac with Apple silicon, so download it there.</>;
  return <>{visitor === 'mac' && `Version ${release.version}, ${release.size}. `}For Macs with Apple silicon.</>;
}

export function Links() {
  return <><a className="quiet-link" href={guide}>Guide</a><a className="quiet-link" href={repository}>GitHub</a></>;
}
