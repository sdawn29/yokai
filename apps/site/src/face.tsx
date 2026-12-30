import { useEffect, useId, useRef } from 'react';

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
