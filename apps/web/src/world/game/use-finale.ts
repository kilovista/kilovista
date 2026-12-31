// SPDX-FileCopyrightText: 2026 Kilovista contributors
// SPDX-License-Identifier: Apache-2.0

import { backBy, gameEntry, pushStage } from '../../navigation/game-history';
import { useTranslation } from 'react-i18next';
import { saveYear } from './year-store';
import { matchesCampaign } from './use-session';
import { useRival } from './use-rival';
import { useRef, useEffectEvent, useMemo, useEffect, useState } from 'react';
import { finaleRequests } from './finale-requests';
import { failure } from '../world-campaign';
import {
  advised,
  effects,
  returnPurchases,
  startTrial,
  keyOf,
  choose,
  replan,
  finish,
  type Choice,
  type Trial,
  type Tab,
} from './finale-state';
import type { Game } from './world-game';

function outdated(
  id: string | undefined,
  entry: { current: string | undefined } | undefined,
  retired: string | undefined,
) {
  return (entry && id !== entry.current) || (id && retired === id);
}
function samePlan(a: Trial, b: Trial) {
  return (
    a.seed === b.seed &&
    a.summary?.safe === b.summary?.safe &&
    keyOf(a) === keyOf(b) &&
    a.added.join() === b.added.join()
  );
}
function restoreTrial(
  old: Trial | undefined,
  stage: ReturnType<typeof gameEntry>['stage'],
  number: number | undefined,
): Trial | undefined {
  if (!old || !stage) {
    return;
  }
  if (stage === 'plan') {
    return replan(old);
  }
  if (stage === 'day' && number) {
    return { ...old, phase: 'day', number, detail: undefined };
  }
  return old.summary ? { ...old, phase: 'result', error: undefined } : undefined;
}

export function useFinale(
  again: (hint?: Game['reminder']) => void,
  entry?: { current: string | undefined },
  version?: string,
) {
  const { t } = useTranslation('world');
  function store(s: Trial) {
    const result = { ...finish(s), stored: saveYear(s, (n) => t('years.year', { n })) };
    if (gameEntry().stage === 'result') {
      history.replaceState({ ...gameEntry(), attempt: result }, '');
    }
    return result;
  }
  const restored = useEffectEvent((s: Trial) => (s.stored === undefined ? store(s) : s));
  const advice = useRef<{ plan: Trial; id?: string } | undefined>(undefined);
  const retired = useRef<string | undefined>(undefined);
  const rival = useRival();
  const [trial, set] = useState<Trial>();
  const seed = trial?.seed ?? 1;
  const { read, previews } = useMemo(() => finaleRequests(seed), [seed]);
  const comparison =
    trial && !trial.effects && (trial.phase === 'play' || trial.phase === 'result')
      ? trial.summary
      : undefined;
  const comparisonTrial = useEffectEvent(() => trial);
  useEffect(() => {
    const trial = comparisonTrial();
    if (!trial || !comparison) {
      return;
    }
    const controller = new AbortController();
    const { signal } = controller;
    void effects(trial, (key) => read(key, signal)).then((rows) => {
      if (signal.aborted) {
        return;
      }
      const state = gameEntry();
      if (state?.stage === 'result' && state.attempt && samePlan(state.attempt, trial)) {
        history.replaceState({ ...state, attempt: { ...state.attempt, effects: rows } }, '');
      }
      set((old) =>
        old && old.phase !== 'plan' && samePlan(old, trial) ? { ...old, effects: rows } : old,
      );
    });
    return () => controller.abort();
  }, [comparison, read]);
  const [season, show] = useState(0);
  const day = trial?.phase === 'day' ? trial.number : undefined;
  const missing = trial?.phase === 'day' ? day && !trial.detail : !trial?.summary;
  const plan = trial && !trial.error && missing ? keyOf(trial) : undefined;
  useEffect(() => {
    if (!plan) {
      return;
    }
    const controller = new AbortController();
    const { signal } = controller;
    function settle(patch: Partial<Trial>) {
      if (signal.aborted) {
        return;
      }
      set((old) => (old && keyOf(old) === plan && old.seed === seed ? { ...old, ...patch } : old));
    }
    void read(plan, signal, day).then(
      (data) =>
        settle('day' in data ? { detail: data, step: data.day.worstStep } : { summary: data }),
      (error: unknown) => settle({ error: failure(error) }),
    );
    return () => controller.abort();
  }, [plan, seed, day, read]);
  useEffect(() => {
    function belongsToSession(riverside: string | undefined) {
      return !outdated(riverside, entry, retired.current) && (!entry || matchesCampaign(version));
    }
    function restore() {
      const { stage, attempt, watched, number, riverside } = gameEntry();
      const pending = advice.current;
      advice.current = undefined;
      if (!belongsToSession(riverside)) {
        set(undefined);
        return;
      }
      if (stage === 'plan' && pending && pending.id === riverside) {
        set(pending.plan);
        return;
      }
      if (watched) {
        set(watched);
        return;
      }
      if (stage === 'result' && attempt) {
        const result = restored(attempt);
        set((old) =>
          old && samePlan(old, result)
            ? { ...result, number: old.number, effects: old.effects ?? result.effects }
            : result,
        );
        return;
      }
      set((old) => restoreTrial(old, stage, number));
    }
    window.addEventListener('popstate', restore);
    return () => window.removeEventListener('popstate', restore);
  }, [entry, version]);
  function start(next?: Trial) {
    retired.current = undefined;
    set(next);
  }
  function open(game: Game) {
    pushStage('plan');
    start(startTrial(game));
  }
  function run() {
    if (!trial?.summary) {
      return;
    }
    rival.clearFailure();
    pushStage('result', { attempt: { ...trial, stored: undefined } });
    show(0);
    set(
      matchMedia('(prefers-reduced-motion: reduce)').matches
        ? store(trial)
        : { ...trial, stored: undefined, phase: 'play' },
    );
  }
  function inspect(number: number) {
    if (!trial) {
      return;
    }
    pushStage('day', { number });
    set({ ...trial, phase: 'day', number, detail: undefined });
  }
  function year(hint?: Game['reminder']) {
    const { riverside, depth } = gameEntry();
    retired.current = riverside;
    if (!backBy(depth ?? 0)) {
      set(undefined);
    }
    again(hint);
  }
  return {
    open,
    start,
    rival,
    active: trial && {
      trial,
      previews,
      season,
      show,
      run,
      inspect,
      challenge: (game: Game) => {
        set({ ...trial, number: undefined });
        rival.challenge(game, trial);
      },
      rival,
      year: () => year(),
      remember: year,
      tryAdvice: () => {
        const answer = rival.state?.answer;
        if (!answer) {
          return;
        }
        const plan = advised(trial, answer);
        advice.current = { plan, id: gameEntry().riverside };
        if (!backBy(2)) {
          advice.current = undefined;
          set(plan);
        }
      },
      end: () => {
        if (!backBy((gameEntry().depth ?? 0) + 1)) {
          history.replaceState({ screen: 'start' }, '', '/');
          window.dispatchEvent(new PopStateEvent('popstate'));
        }
      },
      refund: () => {
        if (trial.added.length) {
          set(returnPurchases(trial));
        }
      },
      retry: () => set({ ...trial, error: undefined }),
      scrub: (step: number) => set({ ...trial, step }),
      selectTab: (tab: Tab) => set((old) => old && { ...old, tab }),
      change: (k: Choice) => set(choose(trial, k)),
      complete: () => {
        if (trial.phase === 'play') {
          set(store(trial));
        }
      },
    },
  };
}
export type Controller = NonNullable<ReturnType<typeof useFinale>['active']>;
