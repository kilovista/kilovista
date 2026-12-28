// SPDX-FileCopyrightText: 2026 Kilovista contributors
// SPDX-License-Identifier: Apache-2.0

import { useTranslation } from 'react-i18next';
import { saveYear } from './year-store';
import { matchesCampaign } from './use-session';
import { useRival } from './use-rival';
import { useRef, useEffectEvent, useMemo, useEffect, useState } from 'react';
import { createKilovistaClient, type FinaleDay, type FinaleSummary } from '../../api/client';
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

function requests(seed: number) {
  const client = createKilovistaClient(location.origin, (url, options) =>
    fetch(url, { ...options, signal: AbortSignal.timeout(15000) }),
  );
  // Share the limit across overlapping runs, even if a player skips and retries.
  const queue: Array<() => void> = [];
  let active = 0;
  async function summary(key: string) {
    if (active === 3) {
      await new Promise<void>((resolve) => queue.push(resolve));
    } else {
      active++;
    }
    try {
      return await client.getCampaignFinale(key, seed);
    } finally {
      const next = queue.shift();
      if (next) {
        next();
      } else {
        active--;
      }
    }
  }
  const cache = new Map<string, Promise<FinaleSummary | FinaleDay>>();
  function read(key: string, n?: number) {
    const id = key + '/' + (n ?? '');
    const hit = cache.get(id);
    if (hit) {
      cache.delete(id);
      cache.set(id, hit);
      return hit;
    }
    const pending = n ? client.getCampaignFinaleDay(key, n, seed) : summary(key);
    cache.set(id, pending);
    if (cache.size > 32) {
      cache.delete(cache.keys().next().value!);
    }
    void pending.catch(() => {
      if (cache.get(id) === pending) {
        cache.delete(id);
      }
    });
    return pending;
  }
  return { read, previews: previewQueue(read) };
}

// Reserve a request slot for a click. Replace queued work on plan or tab changes.
type Job = { key: string; accept: (forecast: FinaleSummary['forecast']) => void };
function previewQueue(read: (key: string) => Promise<FinaleSummary | FinaleDay>) {
  let jobs: Job[] = [];
  let running = 0;
  function pump() {
    while (running < 2 && jobs.length) {
      const batch = jobs;
      const job = jobs.shift()!;
      running++;
      void read(job.key)
        .then(
          (data) => {
            if (jobs === batch && 'forecast' in data) {
              job.accept(data.forecast);
            }
          },
          () => {
            /* A failed preview leaves the action available for a direct retry. */
          },
        )
        .finally(() => {
          running--;
          pump();
        });
    }
  }
  return (batch: Job[]) => {
    jobs = batch;
    pump();
    return () => {
      jobs = [];
    };
  };
}
function push(stage: string, number?: number) {
  history.pushState(
    { ...history.state, stage, number, depth: (history.state?.depth ?? 0) + 1 },
    '',
  );
}
function outdated(
  id: string,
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
export function useFinale(
  again: (hint?: Game['reminder']) => void,
  entry?: { current: string | undefined },
  version?: string,
) {
  const { t } = useTranslation('world');
  function store(s: Trial) {
    const result = { ...finish(s), stored: saveYear(s, (n) => t('years.year', { n })) };
    if (history.state?.stage === 'result') {
      history.replaceState({ ...history.state, attempt: result }, '');
    }
    return result;
  }
  const restored = useEffectEvent((s: Trial) => (s.stored === undefined ? store(s) : s));
  const retired = useRef<string | undefined>(undefined);
  const rival = useRival();
  const [trial, set] = useState<Trial>();
  const seed = trial?.seed ?? 1;
  const { read, previews } = useMemo(() => requests(seed), [seed]);
  useEffect(() => {
    if (!trial?.summary || trial.effects || (trial.phase !== 'play' && trial.phase !== 'result')) {
      return;
    }
    void effects(trial, read).then((rows) => {
      const state = history.state;
      if (state?.stage === 'result' && state.attempt && samePlan(state.attempt, trial)) {
        history.replaceState({ ...state, attempt: { ...state.attempt, effects: rows } }, '');
      }
      set((old) =>
        old && old.phase !== 'plan' && samePlan(old, trial) ? { ...old, effects: rows } : old,
      );
    });
  }, [trial, read]);
  const [season, show] = useState(0);
  useEffect(() => {
    if (!trial || trial.error) {
      return;
    }
    const day = trial.phase === 'day';
    if (day && !trial.number) {
      return;
    }
    if (day ? trial.detail : trial.summary) {
      return;
    }
    function settle(patch: Partial<Trial>) {
      set((old) => (old && old === trial ? { ...old, ...patch } : old));
    }
    void read(keyOf(trial), day ? trial.number : undefined).then(
      (data) =>
        settle('day' in data ? { detail: data, step: data.day.worstStep } : { summary: data }),
      (error: unknown) => settle({ error: failure(error) }),
    );
  }, [trial, read]);
  useEffect(() => {
    function restore() {
      const { stage, attempt, watched, number, riverside } = history.state ?? {};
      if (outdated(riverside, entry, retired.current) || (entry && !matchesCampaign(version))) {
        set(undefined);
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
      set((old) => {
        if (!old || !stage) {
          return undefined;
        }
        if (stage === 'plan') {
          return replan(old);
        }
        if (stage === 'day') {
          return { ...old, phase: number ? 'day' : 'result', number, detail: undefined };
        }
        return { ...old, phase: 'result', error: undefined };
      });
    }
    window.addEventListener('popstate', restore);
    return () => window.removeEventListener('popstate', restore);
  }, [entry, version]);
  function start(next?: Trial) {
    retired.current = undefined;
    set(next);
  }
  function open(game: Game) {
    push('plan');
    start(startTrial(game));
  }
  function run() {
    if (!trial?.summary) {
      return;
    }
    rival.clearFailure();
    push('result');
    history.replaceState({ ...history.state, attempt: { ...trial, stored: undefined } }, '');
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
    push('day', number);
    set({ ...trial, phase: 'day', number, detail: undefined });
  }
  function year(hint?: Game['reminder']) {
    retired.current = history.state.riverside;
    history.go(-history.state.depth);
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
        window.addEventListener('popstate', () => set(advised(trial, answer)), { once: true });
        history.go(-2);
      },
      end: () => history.go(-history.state.depth - 1),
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
