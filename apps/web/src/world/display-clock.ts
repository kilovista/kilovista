// SPDX-FileCopyrightText: 2026 Kilovista contributors
// SPDX-License-Identifier: Apache-2.0

import { clock } from '../ui/format';
import { useLayoutEffect, useEffectEvent, useRef } from 'react';

export function interpolate(a: number, b: number, fraction: number) {
  if (fraction <= 0) {
    return a;
  }
  return fraction >= 1 ? b : a + (b - a) * fraction;
}
// The last quarter holds its sample. The next day starts at its own first sample.
export function displayPosition(elapsed: number, steps: number, repeat: boolean) {
  return Math.min(steps - 1, repeat ? elapsed % steps : elapsed);
}
export function frameDelta(ms: number) {
  return Math.min(100, Math.max(0, ms));
}
type Display = (position: number) => void;
const listeners = new Set<Display>();
export function useDisplay(draw: Display) {
  const latest = useEffectEvent(draw);
  useLayoutEffect(() => {
    const listener: Display = (position) => latest(position);
    listeners.add(listener);
    return () => {
      listeners.delete(listener);
    };
  }, []);
}
let displayed: number | undefined;
function paint(position: number) {
  displayed = position;
  for (const draw of listeners) {
    draw(position);
  }
}

// A timer commits readings even when the frame lands a few ms after the boundary.
export function runClock(
  start: number,
  quarter: number,
  commit: Display,
  reduced: boolean,
  offset = 0,
  daysize = 96,
  repeat = false,
  night = false,
) {
  let elapsed = start * quarter,
    last = performance.now(),
    frame = 0,
    committed = start;
  const advance = () => {
    const now = performance.now();
    if (!document.hidden) {
      elapsed += frameDelta(now - last);
    }
    last = now;
    return elapsed / quarter;
  };
  const reset = () => {
    last = performance.now();
  };
  document.addEventListener('visibilitychange', reset);
  const update = () => {
    const pos = advance();
    const sample = Math.floor(pos + 1e-8);
    if (sample !== committed) {
      committed = sample;
      commit(sample);
    }
    return pos;
  };
  const draw = () => {
    const pos = update();
    paint(offset + (night ? Math.min(daysize, pos) : displayPosition(pos, daysize, repeat)));
    frame = requestAnimationFrame(draw);
  };
  if (!reduced) {
    frame = requestAnimationFrame(draw);
  }
  const timer = window.setInterval(update, 50);
  return () => {
    cancelAnimationFrame(frame);
    clearInterval(timer);
    document.removeEventListener('visibilitychange', reset);
    if (!reduced) {
      displayed = undefined;
      document
        .querySelectorAll<HTMLElement>('.kv-thumb')
        .forEach((el) => el.style.removeProperty('--position'));
    }
  };
}
export function moveClock(from: number, to: number, commit: Display) {
  const start = performance.now();
  let frame = 0;
  let stopped = false;
  let last = from;
  let committed = Math.floor(from);
  function stop(replacing = false) {
    if (stopped) {
      return;
    }
    stopped = true;
    cancelAnimationFrame(frame);
    if (!replacing && last !== committed) {
      paint(committed);
    }
    displayed = undefined;
    document
      .querySelector<HTMLElement>('.world-time-track .kv-thumb')
      ?.style.removeProperty('--position');
    return last;
  }
  function draw() {
    if (stopped) {
      return;
    }
    const progress = Math.min(1, (performance.now() - start) / 600);
    const position = interpolate(from, to, progress);
    const next = Math.floor(position);
    if (next !== committed) {
      committed = next;
      commit(next);
    }
    if (stopped) {
      return;
    }
    last = position;
    paint(position);
    if (progress === 1) {
      stop();
    } else {
      frame = requestAnimationFrame(draw);
    }
  }
  frame = requestAnimationFrame(draw);
  return stop;
}

export function settleOnPause(step: number) {
  const from = displayed;
  if (from === undefined || from <= step || from >= step + 1) {
    return;
  }
  const distance = from - step;
  const start = performance.now();
  let frame = 0;
  function settle() {
    const remaining = Math.max(0, 1 - (performance.now() - start) / 115);
    paint(step + distance * remaining * remaining);
    if (remaining > 0) {
      frame = requestAnimationFrame(settle);
    } else {
      displayed = undefined;
      document
        .querySelector<HTMLElement>('.world-time-track .kv-thumb')
        ?.style.removeProperty('--position');
    }
  }
  frame = requestAnimationFrame(settle);
  return () => {
    cancelAnimationFrame(frame);
    displayed = undefined;
    document
      .querySelector<HTMLElement>('.world-time-track .kv-thumb')
      ?.style.removeProperty('--position');
  };
}

function displayMinute(clocks: Element[], text: string) {
  for (const element of clocks) {
    if (element.textContent !== text) {
      element.textContent = text;
    }
  }
}

export function useMinutes(step: number | undefined) {
  const clocks = useRef<Element[]>([]);
  useLayoutEffect(() => {
    clocks.current =
      step === undefined
        ? []
        : Array.from(document.querySelectorAll('.kv-clock time,.world-time, [data-minute]'));
  });
  useDisplay((position) => {
    if (step === undefined || Math.abs(position - step) > 2) {
      return;
    }
    displayMinute(clocks.current, clock(position));
  });
}
