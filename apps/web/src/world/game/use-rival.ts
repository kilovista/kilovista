// SPDX-FileCopyrightText: 2026 Kilovista contributors
// SPDX-License-Identifier: Apache-2.0

import { useEffect, useState } from 'react';
import { ApiError, createKilovistaClient, type RivalStatus } from '../../api/client';
import { equipment, rivalPlan, type Trial } from './finale-state';
import type { Game } from './world-game';

type Run = { key: string; game: Game; trial: Trial };
export function resumeRun(): Run | undefined {
  return history.state?.stage === 'rival' ? history.state.resume : undefined;
}
const api = () => createKilovistaClient(location.origin);
export function useAvailability(enabled = true) {
  const [available, set] = useState<boolean>();
  useEffect(() => {
    if (!enabled) {
      return;
    }
    let current = true;
    function check() {
      void api()
        .getRivalAvailability()
        .then(
          (value) => {
            if (current) {
              set(value.available);
            }
          },
          () => {
            if (current) {
              set(false);
            }
          },
        );
    }
    check();
    const timer = setInterval(check, 10000);
    return () => {
      current = false;
      clearInterval(timer);
    };
  }, [enabled]);
  return available;
}

export function useRival() {
  const [failed, fail] = useState(false);
  const [run, set] = useState<Run>();
  const [state, update] = useState<RivalStatus>();
  const [waiting, wait] = useState(false);
  useEffect(() => {
    if (!run) {
      return;
    }
    const client = api();
    const { trial: s, key } = run;
    const abort = new AbortController();
    let id = '',
      cancelled = false,
      finished = false;
    let latestRound = 0,
      latestDone = -1;
    let last = Date.now();
    const start = last;

    function cancel() {
      if (history.state?.riverside && history.state?.stage === 'day') {
        return;
      }
      if (resumeRun()?.key === key) {
        return;
      }
      cancelled = !finished;
      if (cancelled && id) {
        void client.cancelRival(id).catch(() => undefined);
      }
      set(undefined);
      update(undefined);
      wait(false);
    }
    window.addEventListener('popstate', cancel);
    const timer = setInterval(() => wait(Date.now() - last >= 20000), 1000);
    let cursor: string | undefined;
    let sequence = 0;
    function report(status: RivalStatus) {
      if (
        status.round < latestRound ||
        (status.round === latestRound && status.done <= latestDone)
      ) {
        return;
      }
      latestRound = status.round;
      latestDone = status.done;
      last = Date.now();
      wait(false);
      update(status);
    }
    async function stream(status: RivalStatus) {
      report(status);
      for await (const { id: eventId, data } of client.streamRivalProgress(
        id,
        cursor,
        abort.signal,
      )) {
        if (abort.signal.aborted) {
          return;
        }
        if (data.runId !== id || (data.kind !== 'reset' && data.eventId <= sequence)) {
          continue;
        }
        sequence = data.eventId;
        cursor = eventId;
        if (data.kind === 'reset') {
          // The next status read establishes the baseline for this cursor.
          latestRound = 0;
          latestDone = -1;
          return;
        }
        if (data.terminal || !data.progress) {
          return;
        }
        report({
          ...status,
          ...data.progress.parameters,
          status: data.status,
          done: data.progress.completedUnits,
          total: data.progress.totalUnits,
        });
      }
    }
    async function read() {
      if (!id) {
        const receipt = await client.submitRival(
          {
            seed: s.seed,
            seasons: s.seasons,
            finale: rivalPlan(equipment(s), s.full, s.spread),
          },
          key,
        );
        id = receipt.id;
        if (cancelled) {
          await client.cancelRival(id);
          return;
        }
      }
      const status = await client.getRival(id);
      if (abort.signal.aborted) {
        return;
      }
      if (status.failure || status.status === 'cancelled') {
        finished = true;
        if (!cancelled) {
          fail(true);
          history.back();
        }
        return;
      }
      if (!status.answer) {
        await stream(status);
        return;
      }
      finished = true;
      clearInterval(timer);
      wait(false);
      update({ ...status, answer: null });
      await new Promise((resolve) => setTimeout(resolve, Math.max(0, start + 3000 - Date.now())));
      if (!abort.signal.aborted) {
        update(status);
      }
    }
    async function follow() {
      while (!abort.signal.aborted && !finished) {
        try {
          await read();
        } catch (error) {
          if (abort.signal.aborted) {
            return;
          }
          if (error instanceof ApiError && error.status < 500) {
            if (!cancelled) {
              fail(true);
              history.back();
            }
            return;
          }
          await new Promise((resolve) => setTimeout(resolve, 1200));
        }
      }
    }
    void follow();
    return () => {
      abort.abort();
      clearInterval(timer);
      window.removeEventListener('popstate', cancel);
    };
  }, [run]);
  return {
    state,
    waiting,
    failed,
    clearFailure: () => fail(false),
    playing: !!run,
    resume: (saved: Run) => set(saved),
    challenge(game: Game, trial: Trial) {
      fail(false);
      const resume = { game, trial: { ...trial, number: undefined }, key: crypto.randomUUID() };
      const entry = history.state;
      if (entry.stage === 'rival') {
        history.replaceState({ ...entry, resume }, '');
      } else {
        history.pushState({ ...entry, stage: 'rival', depth: entry.depth + 1, resume }, '');
      }
      set(resume);
    },
  };
}
