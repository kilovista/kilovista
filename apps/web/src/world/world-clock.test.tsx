// SPDX-FileCopyrightText: 2026 Kilovista contributors
// SPDX-License-Identifier: Apache-2.0

import { act, renderHook } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { useWorldClock } from './world-clock';

describe('estate clock', () => {
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it('plays every 250ms, stops at step 95, restarts, and stops on pause', () => {
    vi.useFakeTimers();
    const { result } = renderHook(() => useWorldClock());
    expect(result.current[0]).toEqual({ step: 26, playing: false });
    expect(vi.getTimerCount()).toBe(0);
    act(() => result.current[1]({ type: 'toggle' }));
    const step = () => result.current[0].step;
    act(() => {
      vi.advanceTimersByTime(249);
    });
    expect(step()).toBe(26);
    act(() => {
      vi.advanceTimersByTime(1);
    });
    expect(step()).toBe(27);
    act(() => result.current[1]({ type: 'scrub', step: 94 }));
    expect(step()).toBe(94);
    act(() => {
      vi.advanceTimersByTime(250);
    });
    expect(result.current[0]).toEqual({ step: 95, playing: false });
    expect(vi.getTimerCount()).toBe(0);
    act(() => result.current[1]({ type: 'toggle' }));
    expect(result.current[0]).toEqual({ step: 0, playing: true });
    act(() => result.current[1]({ type: 'toggle' }));
    act(() => {
      vi.advanceTimersByTime(1000);
    });
    expect(step()).toBe(0);
  });

  it('suspends a running free day for the game and resumes at the same time', () => {
    vi.useFakeTimers();
    const { result, rerender } = renderHook((hidden: boolean) => useWorldClock(hidden), {
      initialProps: false,
    });
    act(() => result.current[1]({ type: 'toggle' }));
    rerender(true);
    expect(vi.getTimerCount()).toBe(0);
    act(() => {
      vi.advanceTimersByTime(2000);
    });
    expect(result.current[0].step).toBe(26);
    rerender(false);
    act(() => {
      vi.advanceTimersByTime(250);
    });
    expect(result.current[0].step).toBe(27);
  });

  it('starts paused with reduced motion and holds the selected step', () => {
    vi.useFakeTimers();
    vi.stubGlobal('matchMedia', () => ({ matches: true }));
    const { result } = renderHook(() => useWorldClock());
    act(() => {
      result.current[1]({ type: 'scrub', step: 40 });
      vi.advanceTimersByTime(1000);
    });
    expect(result.current[0]).toEqual({ step: 40, playing: false });
  });
});
