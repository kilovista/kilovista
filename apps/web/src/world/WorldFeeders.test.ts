// SPDX-FileCopyrightText: 2026 Kilovista contributors
// SPDX-License-Identifier: Apache-2.0

import { renderHook } from '@testing-library/react';
import { expect, it, vi } from 'vitest';
import { useFlowAnimation } from './WorldFeeders';

const invalidate = vi.fn<() => void>();
let frame: (state: { clock: { elapsedTime: number } }, delta: number) => void;
vi.mock('@react-three/fiber', () => ({
  useThree: () => invalidate,
  useFrame: (callback: typeof frame) => {
    frame = callback;
  },
}));

it('holds overloaded arrows even during camera frames and releases the render timer', () => {
  vi.useFakeTimers();
  try {
    const offset = { value: new Float32Array(1) };
    const gain = { value: new Float32Array([1]) };
    const draw = () => frame({ clock: { elapsedTime: 1 } }, 0.05);
    const { rerender } = renderHook(
      (playing: boolean) =>
        useFlowAnimation(playing, { offset, gain }, ['overload'], new Float32Array([50000])),
      { initialProps: false },
    );
    draw();
    expect(offset.value[0]).toBe(0);
    expect(gain.value[0]).toBe(1);
    expect(vi.getTimerCount()).toBe(0);
    rerender(true);
    vi.advanceTimersByTime(40);
    expect(invalidate).toHaveBeenCalledOnce();
    draw();
    const distance = offset.value[0];
    expect(distance).toBeGreaterThan(0);
    rerender(false);
    draw();
    expect(offset.value[0]).toBe(distance);
    expect(vi.getTimerCount()).toBe(0);
  } finally {
    vi.useRealTimers();
  }
});
