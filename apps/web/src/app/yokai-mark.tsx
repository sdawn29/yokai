import { useEffect, useId, useRef } from 'react';
import { usePreferences } from './preferences';

const body = 'M12 2C20 2 22 4 22 12S20 22 12 22 2 20 2 12 4 2 12 2Z';

/** The Yokai spirit: a squircle with two eyes cut out, so one path serves every color and size. */
export function YokaiMark({ size = 20 }: { size?: number }) {
  return <svg aria-hidden="true" focusable="false" width={size} height={size} viewBox="0 0 24 24" fill="currentColor" className="shrink-0">
    <path fillRule="evenodd" d={`${body}M9 8.7a1.4 2.8 0 1 0 0 5.6a1.4 2.8 0 1 0 0-5.6ZM15 8.7a1.4 2.8 0 1 0 0 5.6a1.4 2.8 0 1 0 0-5.6Z`} />
  </svg>;
}

/** The mark while a whole page is on its way: its eyes look around. */
export function WorkingYokaiMark({ size = 40 }: { size?: number }) {
  const mask = useId();
  return <svg aria-hidden="true" focusable="false" width={size} height={size} viewBox="0 0 24 24" className="shrink-0 text-ink">
    <mask id={mask}>
      <rect width="24" height="24" fill="white" />
      <g className="spirit-look"><g className="spirit-blink" fill="black">
        <ellipse cx="9" cy="11.5" rx="1.4" ry="2.8" /><ellipse cx="15" cy="11.5" rx="1.4" ry="2.8" />
      </g></g>
    </mask>
    <path mask={`url(#${mask})`} fill="currentColor" d={body} />
  </svg>;
}

/** How far the watching eyes travel inside the mark, and how near the pointer must be for less than that. */
const gaze = { x: 2.4, y: 2, reach: 160 };

/** The mark on an empty conversation: its eyes follow the pointer and blink now and then. */
export function WatchingYokaiMark({ size = 40 }: { size?: number }) {
  const { motion } = usePreferences();
  const mask = useId();
  const mark = useRef<SVGSVGElement>(null);
  const eyes = useRef<SVGGElement>(null);

  // The eyes are moved directly: the pointer moves far too often to render for.
  useEffect(() => {
    const still = window.matchMedia('(prefers-reduced-motion: reduce)');
    const rest = () => { eyes.current?.style.removeProperty('transform'); };
    if (motion === 'reduced') return rest();
    const look = ({ clientX, clientY }: PointerEvent) => {
      if (still.matches) return rest();
      const box = mark.current?.getBoundingClientRect();
      if (!box || !eyes.current) return;
      const x = clientX - box.left - box.width / 2;
      const y = clientY - box.top - box.height / 2;
      const length = Math.hypot(x, y) || 1;
      const strength = Math.min(1, length / gaze.reach) / length;
      eyes.current.style.transform = `translate(${x * strength * gaze.x}px, ${y * strength * gaze.y}px)`;
    };
    window.addEventListener('pointermove', look);
    document.documentElement.addEventListener('pointerleave', rest);
    still.addEventListener('change', rest);
    return () => {
      window.removeEventListener('pointermove', look);
      document.documentElement.removeEventListener('pointerleave', rest);
      still.removeEventListener('change', rest);
    };
  }, [motion]);

  return <svg ref={mark} aria-hidden="true" focusable="false" width={size} height={size} viewBox="0 0 24 24" className="shrink-0">
    <mask id={mask}>
      <rect width="24" height="24" fill="white" />
      <g ref={eyes} data-gaze="" className="spirit-gaze"><g className="spirit-idle-blink" fill="black">
        <ellipse cx="9" cy="11.5" rx="1.4" ry="2.8" /><ellipse cx="15" cy="11.5" rx="1.4" ry="2.8" />
      </g></g>
    </mask>
    <path mask={`url(#${mask})`} fill="currentColor" d={body} />
  </svg>;
}
