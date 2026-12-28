// SPDX-FileCopyrightText: 2026 Kilovista contributors
// SPDX-License-Identifier: Apache-2.0

import { runClock } from '../display-clock';
import { useEffect, useRef, useEffectEvent } from 'react';

export function usePlayback(
  phase: string,
  send: (event: number | 'skip') => void,
  steps: number,
  frame: number,
  duration: number,
  watching?: number,
  reduced: 'skip' | 'step' = 'skip',
  offset?: number,
) {
  const resume = useEffectEvent(() => frame);
  const title = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    const panel = title.current?.closest('.case-panel,.tutorial-panel');
    if (panel) {
      if (document.scrollingElement) {
        document.scrollingElement.scrollTop = 0;
      }
      panel.scrollTop = 0;
      panel.parentElement!.scrollTop = 0;
    }
    title.current?.focus({ preventScroll: true });
  }, [phase]);
  useEffect(() => {
    if (phase !== 'play' && !watching) {
      return;
    }
    const reduceMotion = !!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    if (reduced === 'skip' && reduceMotion) {
      send(watching ? steps : 'skip');
      return;
    }
    return runClock(
      resume(),
      duration / steps,
      send,
      reduceMotion,
      offset,
      steps,
      offset === undefined && !watching,
      offset !== undefined && !watching,
    );
  }, [phase, send, steps, watching, duration, reduced, offset]);
  return title;
}
