// SPDX-FileCopyrightText: 2026 Kilovista contributors
// SPDX-License-Identifier: Apache-2.0

import { useEffectEvent, useLayoutEffect, useRef, useState } from 'react';
import { moveClock } from '../display-clock';
import type { Game } from './world-game';

export function useForecastClock(game: Game | undefined, visible: boolean, initialStep: number) {
  const [forecast, setStep] = useState(initialStep);
  const stop = useRef<ReturnType<typeof moveClock>>(undefined);
  // History is stable across revisions and navigation, and new for each season or year.
  const season = game?.history;
  const opened = useRef<Game['history']>(undefined);
  const moved = useRef<Game['history']>(undefined);
  const plan =
    visible && game?.phase === 'plan' && game.season === game.plan.season ? game.plan : undefined;

  function cancel(replacing = false) {
    const previous = stop.current;
    stop.current = undefined;
    return previous?.(replacing);
  }
  const follow = useEffectEvent(() => {
    if (!plan || moved.current === season) {
      // The display listeners may already belong to free play or playback.
      cancel(true);
      return;
    }
    const target = plan.hardDay.step;
    if (
      opened.current !== season ||
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
    ) {
      cancel();
      opened.current = season;
      setStep(target);
      return;
    }
    const from = cancel(true) ?? forecast;
    if (from !== target) {
      stop.current = moveClock(from, target, setStep);
    }
  });
  useLayoutEffect(() => {
    follow();
  }, [season, plan]);
  useLayoutEffect(
    () => () => {
      cancel(true);
    },
    [],
  );
  function scrub(step: number) {
    moved.current = season;
    cancel();
    setStep(step);
  }
  return { forecast, scrub };
}
