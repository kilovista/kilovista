// SPDX-FileCopyrightText: 2026 Kilovista contributors
// SPDX-License-Identifier: Apache-2.0

import { deadline } from '../../api/reads';
import { useBest } from './use-best';
import { useState, useCallback, useEffect } from 'react';
import {
  createKilovistaClient,
  type CampaignTutorial,
  type TutorialChoice,
} from '../../api/client';

export function won(choice: TutorialChoice) {
  return choice.limitStar && choice.carStar && choice.billStar;
}

export function cause(data: CampaignTutorial, choice: TutorialChoice) {
  if (!choice.limitStar) {
    return 'over';
  }
  if (!choice.carStar) {
    return 'short';
  }
  if (won(choice)) {
    return 'held';
  }
  return data.choices.some((c) => won(c) && c.startStep > choice.startStep) ? 'later' : 'earlier';
}

type Night = {
  data: CampaignTutorial;
  phase: 'plan' | 'play' | 'result';
  index: number;
  last?: TutorialChoice;
  step: number;
};
type Lesson = Night | { phase: 'loading' | 'retry' };

function isNight(value: Lesson | undefined): value is Night {
  return !!value && 'data' in value;
}

export function useTutorial(visible = true) {
  const { best, record } = useBest('house');

  const [lesson, set] = useState<Lesson>();
  function open() {
    set({ phase: 'loading' });
  }
  useEffect(() => {
    if (!visible || lesson?.phase !== 'loading') {
      return;
    }
    const request = new AbortController();
    const settle = (next: Lesson) => {
      if (!request.signal.aborted) {
        set((old) => (old === lesson ? next : old));
      }
    };
    void createKilovistaClient(location.origin)
      .getCampaignTutorial(deadline(request.signal))
      .then(
        (data) => settle({ phase: 'plan', data, index: 0, step: data.arrivalStep }),
        () => settle({ phase: 'retry' }),
      );
    return () => request.abort();
  }, [lesson, visible]);
  useEffect(() => {
    if (lesson?.phase === 'result' && lesson.last) {
      const { limitStar, carStar, billStar } = lesson.last;
      record([limitStar, carStar, billStar].filter(Boolean).length);
    }
  }, [lesson, record]);
  const send = useCallback((event: number | 'skip' | 'play' | 'again' | { index: number }) => {
    set((old) => {
      if (!isNight(old)) {
        return old;
      }
      const { data, index } = old;
      if (typeof event === 'object') {
        return { ...old, index: event.index };
      }
      if (event === 'again') {
        return { ...old, phase: 'plan', step: data.arrivalStep };
      }
      if (event === 'play') {
        return { ...old, phase: 'play', step: data.arrivalStep };
      }
      if (old.phase !== 'play') {
        return old;
      }
      const step = event === 'skip' ? data.departureStep : data.arrivalStep + event;
      if (step >= data.departureStep) {
        return { ...old, phase: 'result', step: data.departureStep, last: data.choices[index]! };
      }
      return step === old.step ? old : { ...old, step };
    });
  }, []);
  function close() {
    set(undefined);
  }
  return { lesson, best, open, close, nightAction: send };
}
export type TutorialState = ReturnType<typeof useTutorial>;
export type { Night, Lesson };
