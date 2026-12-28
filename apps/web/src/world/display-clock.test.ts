// SPDX-FileCopyrightText: 2026 Kilovista contributors
// SPDX-License-Identifier: Apache-2.0

import { expect, it } from 'vitest';
import { interpolate, frameDelta, displayPosition } from './display-clock';

it('matches samples and stays in the interval for increasing and decreasing levels', () => {
  for (const [a, b] of [
    [0, 100],
    [80, 10],
  ] as const) {
    expect(interpolate(a, b, 0)).toBe(a);
    expect(interpolate(a, b, 1)).toBe(b);
    expect(interpolate(a, b, 0.5)).toBe((a + b) / 2);
    for (const t of [-1, 0.01, 0.9, 2]) {
      expect(interpolate(a, b, t)).toBeGreaterThanOrEqual(Math.min(a, b));
      expect(interpolate(a, b, t)).toBeLessThanOrEqual(Math.max(a, b));
    }
  }
});
it('cuts between days and seasons and clamps time after sleep', () => {
  expect(displayPosition(95.9, 96, true)).toBe(95);
  expect(displayPosition(96, 96, true)).toBe(0);
  expect(displayPosition(288, 96, false)).toBe(95);
  expect(displayPosition(0, 96, false)).toBe(0);
  expect(frameDelta(16000)).toBe(100);
  expect(frameDelta(16)).toBe(16);
});
