// SPDX-FileCopyrightText: 2026 Kilovista contributors
// SPDX-License-Identifier: Apache-2.0

import { gameEntry, pushStage, type Run } from '../../navigation/game-history';
import { useEffect, useState } from 'react';
import {
  ApiError,
  createKilovistaClient,
  type ProgressEvent,
  type RivalStatus,
} from '../../api/client';
import { equipment, rivalPlan, type Trial } from './finale-state';
import type { Game } from './world-game';

export function resumeRun(): Run | undefined {
  const entry = gameEntry();
  return entry.stage === 'rival' ? entry.resume : undefined;
}
const api = () => createKilovistaClient(location.origin);
export function useAvailability(enabled = true) {
  const [available, set] = useState<boolean>();
  useEffect(() => {
    if (!enabled) {
      return;
    }
    let request: AbortController | undefined;
    let timer: ReturnType<typeof setTimeout>;
    function stop() {
      clearTimeout(timer);
      request?.abort();
    }
    function check() {
      stop();
      if (document.hidden) {
        return;
      }
      request = new AbortController();
      const { signal } = request;
      void api()
        .getRivalAvailability(AbortSignal.any([signal, AbortSignal.timeout(10000)]))
        .then(
          (value) => value.available,
          () => false,
        )
        .then((result) => {
          if (!signal.aborted) {
            set(result);
            timer = setTimeout(check, 10000);
          }
        });
    }
    check();
    document.addEventListener('visibilitychange', check);
    return () => {
      stop();
      document.removeEventListener('visibilitychange', check);
    };
  }, [enabled]);
  return available;
}

function retryDelay(error: unknown) {
  if (error instanceof ApiError && error.status === 503 && error.retryAfter) {
    // The local API expresses capacity backoff as a number of seconds.
    const seconds = Number(error.retryAfter);
    if (Number.isSafeInteger(seconds) && seconds > 0) {
      return Math.min(seconds, 86400) * 1000;
    }
  }
  return 1200;
}

function pause(ms: number, signal: AbortSignal) {
  if (signal.aborted) {
    return;
  }
  return new Promise<void>((resolve) => {
    function done() {
      signal.removeEventListener('abort', done);
      clearTimeout(timer);
      resolve();
    }
    const timer = setTimeout(done, ms);
    signal.addEventListener('abort', done, { once: true });
  });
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
      if (gameEntry().riverside && gameEntry().stage === 'day') {
        return;
      }
      if (resumeRun()?.key === key) {
        return;
      }
      cancelled = !finished;
      if (cancelled && id) {
        void client.cancelRival(id, AbortSignal.timeout(15000)).catch(() => undefined);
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
    function stale(data: ProgressEvent) {
      return data.runId !== id || (data.kind !== 'reset' && data.eventId <= sequence);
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
        if (stale(data)) {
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
      // A clean EOF from a proxy must not create a tight status/reconnect loop.
      await pause(300, abort.signal);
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
          // A Back navigation still needs the ID so the admitted run can be cancelled.
          AbortSignal.timeout(15000),
        );
        id = receipt.id;
        if (cancelled) {
          await client.cancelRival(id, AbortSignal.timeout(15000));
          return;
        }
      }
      const status = await client.getRival(
        id,
        AbortSignal.any([abort.signal, AbortSignal.timeout(15000)]),
      );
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
      await pause(Math.max(0, start + 3000 - Date.now()), abort.signal);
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
          await pause(retryDelay(error), abort.signal);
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
      const entry = gameEntry();
      if (entry.stage === 'rival') {
        history.replaceState({ ...entry, resume }, '');
      } else {
        pushStage('rival', { resume });
      }
      set(resume);
    },
  };
}
