import assert from 'node:assert/strict';
import { test } from 'node:test';
import { setTimeout } from 'node:timers/promises';
import { QueryClient, QueryObserver } from '@tanstack/react-query';
import { createRedraw } from './redraw.ts';

function watch(delay: number) {
  const cache = new QueryClient();
  let content = 0, shown = 0;
  const observer = new QueryObserver(cache, { queryKey: ['v'], queryFn: async () => {
    const read = content;
    await setTimeout(delay);
    return read;
  } });
  const stop = observer.subscribe(({ data }) => { shown = data ?? shown; });
  return { redraw: createRedraw(cache), change: () => ++content, shown: () => shown, stop };
}

test('a redraw asked for during the first load is not lost', async () => {
  const view = watch(30);
  view.change();
  await setTimeout(5);
  view.change();
  view.redraw(['v']);
  await setTimeout(100);
  assert.equal(view.shown(), 2);
  view.stop();
});

test('redraws that arrive faster than a render still reach the screen', async () => {
  const view = watch(40);
  await setTimeout(50);
  for (let step = 0; step < 8; step++) {
    view.change();
    view.redraw(['v']);
    await setTimeout(25);
  }
  assert.ok(view.shown() > 0);
  view.stop();
});
