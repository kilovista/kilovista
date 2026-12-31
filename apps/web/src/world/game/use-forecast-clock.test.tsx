// SPDX-FileCopyrightText: 2026 Kilovista contributors
// SPDX-License-Identifier: Apache-2.0

import { act, render, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { moveClock, useDisplay } from '../display-clock';
import { WorldTimeline } from '../WorldTimeline';
import { useForecastClock } from './use-forecast-clock';
import { answer, rules } from './campaign.test-support';
import { advance, begin, initial } from './world-game';

beforeEach(() => {
  vi.useFakeTimers();
  vi.stubGlobal('matchMedia', () => ({ matches: false }));
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

function advanceTime(ms: number) {
  act(() => {
    vi.advanceTimersByTime(ms);
  });
}
function timeline() {
  render(<WorldTimeline step={28} playing={false} onScrub={() => {}} />);
  const thumb = document.querySelector<HTMLElement>('.world-time-track .kv-thumb')!;
  return () => thumb.style.getPropertyValue('--position');
}
it.each([
  [28, 40],
  [40, 28],
] as const)('commits and paints from %i to %i', (from, to) => {
  const position = timeline();
  let step = from as number;
  const paints: number[] = [];
  renderHook(() =>
    useDisplay((value) => {
      expect(step).toBe(Math.floor(value));
      paints.push(value);
    }),
  );
  moveClock(from, to, (n) => {
    step = n;
  });
  advanceTime(160);
  expect(paints.at(-1)).toBeCloseTo(from + ((to - from) * 160) / 600);
  expect(position()).not.toBe('');
  advanceTime(480);
  expect(step).toBe(to);
  expect(paints.at(-1)).toBe(to);
  expect(position()).toBe('');
  const count = paints.length;
  advanceTime(100);
  expect(paints).toHaveLength(count);
});

it('restores the committed minute and discards a cancelled frame even if already queued', () => {
  const position = timeline();
  const frames: FrameRequestCallback[] = [];
  vi.stubGlobal('requestAnimationFrame', (fn: FrameRequestCallback) => frames.push(fn));
  const paints: number[] = [];
  renderHook(() => useDisplay((value) => paints.push(value)));
  const commit = vi.fn<(step: number) => void>();
  const stop = moveClock(28, 30, commit);
  advanceTime(160);
  frames[0]!(160);
  expect(position()).not.toBe('');
  stop();
  expect(position()).toBe('');
  expect(document.querySelector('.world-time')).toHaveTextContent('19:00');
  expect(paints.at(-1)).toBe(28);
  frames[1]!(300);
  expect(commit).not.toHaveBeenCalled();
  expect(paints).toHaveLength(2);
});

it('draws with the latest subscriber and stops delivering frames on unmount', () => {
  const first = vi.fn<(value: number) => void>();
  const next = vi.fn<(value: number) => void>();
  const view = renderHook((draw) => useDisplay(draw), { initialProps: first });
  const stop = moveClock(28, 30, vi.fn());
  advanceTime(16);
  view.rerender(next);
  advanceTime(16);
  view.unmount();
  advanceTime(16);
  stop();
  expect(first).toHaveBeenCalledOnce();
  expect(next).toHaveBeenCalledOnce();
});

it('commits only integer crossings while the display keeps drawing fractional frames', () => {
  const draw = vi.fn<(value: number) => void>();
  const commit = vi.fn<(value: number) => void>();
  renderHook(() => useDisplay(draw));
  moveClock(28, 30, commit);
  advanceTime(650);
  expect(commit.mock.calls).toEqual([[29], [30]]);
  expect(draw.mock.calls.length).toBeGreaterThan(30);
});

it('cannot paint or queue another frame when stopped during a commit', () => {
  const paint = vi.fn<(value: number) => void>();
  renderHook(() => useDisplay(paint));
  const stop = moveClock(28, 40, () => {
    stop(true);
  });
  advanceTime(48);
  const frames = paint.mock.calls.length;
  expect(frames).toBeGreaterThan(0);
  advanceTime(64);
  expect(paint).toHaveBeenCalledTimes(frames);
  expect(vi.getTimerCount()).toBe(0);
});

function clock() {
  const game = begin(rules, answer(initial(rules)));
  function revision(step: number) {
    return { ...game, plan: { ...game.plan, hardDay: { ...game.plan.hardDay, step } } };
  }
  const paints: number[] = [];
  const { result, rerender } = renderHook(
    ({ game, visible }) => {
      useDisplay((value) => paints.push(value));
      return useForecastClock(game, visible, 26);
    },
    { initialProps: { game: revision(28), visible: true } },
  );
  const change = (step: number) => rerender({ game: revision(step), visible: true });
  change(40);
  return { result, rerender, game, change, paints };
}

it.each(['play', 'leave', 'scrub'])('stops painting after %s', (action) => {
  const { result, rerender, game, paints } = clock();
  advanceTime(160);
  expect(paints.at(-1)).toBeCloseTo(31.2);
  if (action === 'scrub') {
    act(() => result.current.scrub(8));
  } else {
    rerender({
      game: action === 'play' ? advance(game, 'play') : game,
      visible: action !== 'leave',
    });
  }
  const count = paints.length;
  advanceTime(800);
  expect(paints).toHaveLength(count);
  expect(result.current.forecast).toBe(action === 'scrub' ? 8 : 31);
});

it('leaves the free-play clock on its own hour when the plan disappears', () => {
  const { rerender, game, paints } = clock();
  advanceTime(32);
  expect(paints.at(-1)).toBeCloseTo(28.64);
  render(<WorldTimeline step={26} playing={false} onScrub={() => {}} />);
  const count = paints.length;
  rerender({ game, visible: false });
  advanceTime(800);
  expect(paints).toHaveLength(count);
  expect(document.querySelector('.world-time')).toHaveTextContent('18:30');
});

it('keeps the scrubbed hour past the end of a purchase move', () => {
  const { result, rerender, game } = clock();
  act(() => result.current.scrub(8));
  const bought = advance(game, 'BA');
  const plan = answer(bought.selection);
  plan.hardDay = { ...plan.hardDay, step: 40 };
  rerender({ game: { ...bought, plan }, visible: true });
  advanceTime(800);
  expect(result.current.forecast).toBe(8);
});

it('hands the fractional position to the replacement without further old paints', () => {
  const { change, paints, result } = clock();
  advanceTime(160);
  expect(paints.at(-1)).toBeCloseTo(31.2);
  change(28);
  paints.length = 0;
  advanceTime(160);
  expect(paints.at(-1)).toBeCloseTo(31.2 - (3.2 * 160) / 600);
  advanceTime(500);
  expect(paints).toEqual([...paints].sort((a, b) => b - a));
  expect(paints.at(-1)).toBe(28);
  expect(result.current.forecast).toBe(28);
});

it('goes directly to the new step with reduced motion', () => {
  vi.stubGlobal('matchMedia', () => ({ matches: true }));
  const { result, paints } = clock();
  expect(result.current.forecast).toBe(40);
  advanceTime(640);
  expect(paints).toEqual([]);
});
