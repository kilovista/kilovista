// SPDX-FileCopyrightText: 2026 Kilovista contributors
// SPDX-License-Identifier: Apache-2.0

import { runClock, settleOnPause } from './display-clock';
import { useEffect, useReducer, useEffectEvent, useState, useLayoutEffect } from 'react';
import { worldStepCount } from './world-preview';

export const eveningStep = 26; // 18:30 on the noon-to-noon timeline.
const last = worldStepCount - 1;

type Clock = Readonly<{ step: number; playing: boolean }>;

type ClockAction = { type: 'toggle' } | { type: 'tick' } | { type: 'scrub'; step: number };

function advanceClock(clock: Clock, action: ClockAction): Clock {
  switch (action.type) {
    case 'toggle':
      return { ...clock, step: clock.step === last ? 0 : clock.step, playing: !clock.playing };
    case 'tick':
      return clock.playing
        ? { ...clock, step: clock.step + 1, playing: clock.step + 1 < last }
        : clock;
    case 'scrub':
      return {
        ...clock,
        step: Math.max(0, Math.min(action.step, last)),
        playing: clock.playing && action.step < last,
      };
  }
}

function initialClock(): Clock {
  return {
    step: eveningStep,
    playing: false,
  };
}

export function useWorldClock(suspended = false) {
  const [clock, dispatch] = useReducer(advanceClock, undefined, initialClock);
  const current = useEffectEvent(() => clock.step);
  const [revision, reset] = useState(0);
  useLayoutEffect(() => {
    if (!clock.playing && !suspended) {
      return settleOnPause(clock.step);
    }
  }, [clock.playing, clock.step, suspended]);
  useEffect(() => {
    if (clock.playing && !suspended) {
      return runClock(
        current(),
        250,
        () => dispatch({ type: 'tick' }),
        !!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches,
      );
    }
  }, [clock.playing, suspended, revision]);
  return [
    clock,
    (action: ClockAction) => {
      if (action.type === 'scrub') {
        reset((n) => n + 1);
      }
      dispatch(action);
    },
  ] as const;
}
