import { useEffect, useId, useRef, useState } from 'react';
import type { AgentTurnView } from '@yokai/workbench-contract';
import { reducedMotion } from '../../../app/motion';

/** How long after new text the writing still counts as the status. */
const writingMs = 1500;
/** Short waits pass without a clock. */
const clockAfterMs = 5000;

export function formatDuration(ms: number) {
  const seconds = Math.floor(Math.max(0, ms) / 1000);
  const hours = Math.floor(seconds / 3600);
  const minutes = Math.floor(seconds / 60) % 60;
  return `${hours ? `${hours}h ` : ''}${hours || minutes ? `${minutes}m ` : ''}${seconds % 60}s`;
}

/** The Yokai mark with eyes that move: looking around while it thinks, scanning while it works. */
export function Spirit({ working, mood }: { working?: 'read' | 'edit' | 'execute' | 'other'; mood?: 'completed' | 'failed' }) {
  const mask = useId();
  return <svg aria-hidden="true" focusable="false" data-working={working || undefined} data-mood={mood} width={16} height={16} viewBox="0 0 24 24" className="shrink-0 text-ink">
    <mask id={mask}>
      <rect width="24" height="24" fill="white" />
      <g className="spirit-look"><g className="spirit-blink" fill="black">
        {mood === 'completed' || mood === 'failed'
          ? <path d={mood === 'completed' ? 'M7 12Q9 8 11 12M13 12Q15 8 17 12' : 'M7 12L10 10M14 10L17 12'}
              stroke="black" strokeWidth="2" strokeLinecap="round" fill="none" />
          : <><ellipse cx="9" cy="11.5" rx="1.6" ry="3" /><ellipse cx="15" cy="11.5" rx="1.6" ry="3" /></>}
      </g></g>
    </mask>
    <path mask={`url(#${mask})`} fill="currentColor" d="M12 2C20 2 22 4 22 12S20 22 12 22 2 20 2 12 4 2 12 2Z" />
  </svg>;
}

/** Only react to a turn finishing in view, never to opening saved history. */
export function TurnReaction({ status }: { status: AgentTurnView['status'] }) {
  const previous = useRef(status);
  const [visible, setVisible] = useState(false);
  useEffect(() => {
    const finished = previous.current === 'running' && (status === 'completed' || status === 'failed');
    previous.current = status;
    if (!finished || reducedMotion()) return;
    setVisible(true);
    const timer = window.setTimeout(() => setVisible(false), 1400);
    return () => window.clearTimeout(timer);
  }, [status]);
  return visible && (status === 'completed' || status === 'failed') ? <Spirit mood={status} /> : null;
}

export function isWaiting({ approval, questions }: AgentTurnView) {
  return approval?.status === 'pending' || Boolean(questions?.some(({ status }) => status === 'pending'));
}

/** How long the turn has run, once that is worth knowing. */
export function Clock({ since }: { since?: number }) {
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, []);
  const elapsed = since === undefined ? 0 : now - since;
  return elapsed >= clockAfterMs && <span className="ms-auto shrink-0 text-caption tabular-nums text-subtle">{formatDuration(elapsed)}</span>;
}

/** Whether text has just arrived. */
function useWriting(turn: AgentTurnView) {
  const written = turn.response.length + (turn.proposedPlan?.text.length ?? 0);
  const [seen, setSeen] = useState(written);
  const [writing, setWriting] = useState(false);
  if (written !== seen) {
    setSeen(written);
    setWriting(true);
  }
  useEffect(() => {
    if (!writing) return;
    const timer = window.setTimeout(() => setWriting(false), writingMs);
    return () => window.clearTimeout(timer);
  }, [writing, seen]);
  return writing;
}

/**
 * The live status of a running turn, under its newest output. While the reply ends in a line of work (`logged`), or a
 * call above still runs, that line says what is happening, and while the turn waits for you its card does.
 */
export function LiveStatus({ turn, logged }: { turn: AgentTurnView; logged: boolean }) {
  const writing = useWriting(turn);
  // Text that is arriving says more than a label beside it would.
  if (logged || turn.toolCalls?.some(({ status }) => status === 'in_progress') || isWaiting(turn) || writing) return null;
  return <p data-live className="flex min-h-7.5 items-center gap-2 text-xs">
    <Spirit />
    <span className="activity-shimmer">Thinking</span>
    <Clock since={turn.startedAt} />
  </p>;
}
