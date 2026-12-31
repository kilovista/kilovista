// SPDX-FileCopyrightText: 2026 Kilovista contributors
// SPDX-License-Identifier: Apache-2.0

import { caseId } from './case-id';
import { deadline } from '../../api/reads';
import { usePreferences } from '../../i18n/preferences';
import { useEffect, useReducer, useState } from 'react';
import { measurements, prices } from '../../ui/format';
import { useTranslation } from 'react-i18next';
import { createKilovistaClient, type CaseReplay } from '../../api/client';
import { seasonalLight } from '../world-light';
import type { SceneSeason } from '../world-mood';
import { usePlayback } from './use-playback';

export function useReplay(id: string) {
  const [attempt, retry] = useReducer((n: number) => n + 1, 0);
  const [answer, set] = useState<{ id: string; attempt: number; data: CaseReplay | null }>();
  useEffect(() => {
    const request = new AbortController();
    function settle(data: CaseReplay | null) {
      if (!request.signal.aborted) {
        set({ id, attempt, data });
      }
    }
    void createKilovistaClient(location.origin)
      .getCase(id, deadline(request.signal))
      .then(settle, () => settle(null));
    return () => request.abort();
  }, [id, attempt]);
  return { data: answer?.id === id && answer.attempt === attempt ? answer.data : undefined, retry };
}

type State = {
  last?: CaseReplay['choices'][number];
  positions: readonly number[];
  phase: 'plan' | 'play' | 'result';
  frame: number;
};
type Action = number | 'skip' | 'play' | 'again' | { positions: number[] };

export function advance(state: State, action: Action, length: number): State {
  if (action === 'again') {
    return { ...state, phase: 'plan', frame: 0 };
  }
  if (state.phase === 'plan') {
    if (typeof action === 'object') {
      return { ...state, ...action };
    }
    if (action === 'play') {
      return { ...state, phase: 'play' };
    }
  }
  if (state.phase !== 'play') {
    return state;
  }
  if (action === 'skip' || (typeof action === 'number' && action >= length)) {
    return { ...state, phase: 'result', frame: length };
  }
  return typeof action === 'number' && action > state.frame ? { ...state, frame: action } : state;
}

export function isOverload(key?: string) {
  return key === 'overload' || key === 'export';
}

export function caseSky(season: SceneSeason, step: number): 'moon' | 'sun' {
  const { daylight, lightsOn } = seasonalLight(season, step);
  return lightsOn && daylight <= 0.6 ? 'moon' : 'sun';
}

export function useCase(
  data: CaseReplay,
  season: SceneSeason,
  defaults: readonly number[],
  record: (score: number) => void,
) {
  usePreferences();
  // Annual cases use hundredths of the replay instead of quarter-hour indices.
  const annual = data.id === caseId.nurse;
  const length = annual ? 100 : data.endStep - data.startStep;
  const [state, send] = useReducer(
    (s: State, a: Action) => {
      const next = advance(s, a, length);
      if (a === 'again') {
        const last = data.choices.find((c) => c.positions.every((p, i) => p === s.positions[i]));
        return { ...next, last };
      }
      return next;
    },
    {
      positions: defaults,
      phase: 'plan',
      frame: 0,
    },
  );
  const { phase, positions } = state;
  const { t, i18n } = useTranslation('world');
  const heading = usePlayback(
    phase,
    send,
    length,
    state.frame,
    20000,
    undefined,
    annual ? 'skip' : 'step',
    data.startStep,
  );
  const choice = data.choices.find((c) => c.positions.every((p, i) => p === positions[i]));
  if (!choice) {
    throw new Error('Missing replay for the selected case settings');
  }
  const { scores } = choice;
  const stars = scores.filter((s) => s.earned).length;
  const cause = scores.find((s) => !s.earned)?.cause;
  const step = phase === 'result' && cause ? cause.step : data.startStep + state.frame;
  const number = (n: number) =>
    (n / 1000).toLocaleString(i18n.language, { maximumFractionDigits: 1 });
  const fixed = (n: number, digits: number) =>
    n.toLocaleString(i18n.language, {
      useGrouping: 'always',
      minimumFractionDigits: digits,
      maximumFractionDigits: digits,
    });
  useEffect(() => {
    if (phase === 'result') {
      record(stars);
    }
  }, [phase, stars, record]);
  return {
    ...state,
    elapsed: state.frame,
    money: prices(i18n.language),
    units: measurements(i18n.language),
    t,
    send,
    choice,
    data,
    scores,
    stars,
    cause,
    number,
    fixed,
    sky: caseSky(season, step),
    heading,
    length,
    step,
    frame: step - data.startStep,
  };
}
export type Session = ReturnType<typeof useCase>;
