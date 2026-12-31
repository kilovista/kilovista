// SPDX-FileCopyrightText: 2026 Kilovista contributors
// SPDX-License-Identifier: Apache-2.0

import { StrictMode } from 'react';
import { renderHook } from '@testing-library/react';
import { expect, it, vi } from 'vitest';
import { BoxGeometry } from 'three';
import { useGeometry, useInstanceCapacity, mergeAndDispose } from './scene-geometry';

it('disposes intermediate parts and keeps their merged attributes', () => {
  const parts = [new BoxGeometry(), new BoxGeometry()];
  const dispose = vi.fn<() => void>();
  parts.forEach((g) => g.addEventListener('dispose', dispose));
  const merged = mergeAndDispose(parts);
  expect(dispose).toHaveBeenCalledTimes(2);
  expect(merged.getAttribute('position').count).toBe(48);
  merged.dispose();
});

it('grows a buffer only when it runs out of space', () => {
  const view = renderHook((n) => useInstanceCapacity(n), { initialProps: 0 });
  for (const [count, capacity] of [
    [0, 0],
    [1, 8],
    [0, 8],
    [9, 16],
    [7, 16],
    [16, 16],
  ] as const) {
    view.rerender(count);
    expect(view.result.current).toBe(capacity);
  }
});

it('releases shared geometry exactly once after the last user under Strict Mode', async () => {
  const original = new BoxGeometry();
  const replacement = new BoxGeometry();
  const dispose = vi.fn<() => void>();
  original.addEventListener('dispose', dispose);
  replacement.addEventListener('dispose', dispose);
  const mount = () =>
    renderHook((shape) => useGeometry(shape), {
      initialProps: original,
      wrapper: StrictMode,
    });
  const a = mount();
  const b = mount();
  await Promise.resolve();
  expect(dispose).not.toHaveBeenCalled();
  a.rerender(replacement);
  await Promise.resolve();
  expect(dispose).not.toHaveBeenCalled();
  b.unmount();
  await Promise.resolve();
  expect(dispose).toHaveBeenCalledOnce();
  a.unmount();
  await Promise.resolve();
  expect(dispose).toHaveBeenCalledTimes(2);
});
