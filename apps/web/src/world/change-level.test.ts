// SPDX-FileCopyrightText: 2026 Kilovista contributors
// SPDX-License-Identifier: Apache-2.0

import { afterEach, expect, it, vi } from 'vitest';
import { changeLevel } from './change-level';

const original = Object.getOwnPropertyDescriptor(document, 'startViewTransition');
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  if (original) {
    Object.defineProperty(document, 'startViewTransition', original);
  } else {
    Reflect.deleteProperty(document, 'startViewTransition');
  }
  document.querySelector('.world-canvas')?.remove();
});

function transition(reduced = false) {
  vi.useFakeTimers();
  vi.stubGlobal('matchMedia', () => ({ matches: reduced }));
  const skipTransition = vi.fn<() => void>();
  const canvas = document.createElement('div');
  canvas.className = 'world-canvas';
  canvas.dataset.covered = 'true';
  document.body.append(canvas);
  let frame: () => Promise<void>;
  Object.defineProperty(document, 'startViewTransition', {
    configurable: true,
    value: (update: () => Promise<void>) => {
      frame = update;
      return { ready: Promise.resolve(), skipTransition };
    },
  });
  const update = vi.fn<() => void>();
  const skip = changeLevel(update);
  return { canvas, update, skip, skipTransition, frame: () => frame() };
}

it('switches immediately on reduced motion and skips capture', () => {
  const { update, skip } = transition(true);
  expect(update).toHaveBeenCalledOnce();
  expect(skip).toBeUndefined();
});

it('does not wait on a lost context or a detached fallback', async () => {
  for (const lost of [true, false]) {
    const { frame, canvas } = transition();
    if (lost) {
      canvas.dataset.contextLost = 'true';
    } else {
      canvas.remove();
    }
    await frame();
    expect(vi.getTimerCount()).toBe(0);
    canvas.remove();
  }
});

it.each(['ready', 'lost', 'cancel', 'timeout'])('ends capture on %s', async (reason) => {
  const { update, skip, frame, canvas } = transition();
  const completed = frame();
  expect(update).toHaveBeenCalledOnce();
  expect(vi.getTimerCount()).toBe(1);
  switch (reason) {
    case 'ready':
      canvas.dataset.covered = 'false';
      break;
    case 'lost':
      canvas.dataset.contextLost = 'true';
      break;
    case 'cancel':
      skip?.();
      break;
    case 'timeout':
      vi.advanceTimersByTime(150);
      break;
  }
  await completed;
  expect(vi.getTimerCount()).toBe(0);
});

it('ignores a stale update callback after a new navigation', async () => {
  const { frame, update, skip, skipTransition } = transition();
  skip?.();
  await frame();
  expect(skipTransition).toHaveBeenCalledOnce();
  expect(update).not.toHaveBeenCalled();
});
