// SPDX-FileCopyrightText: 2026 Kilovista contributors
// SPDX-License-Identifier: Apache-2.0

import { createKilovistaClient, type FinaleForecast } from '../../api/client';
import { cachedReads, deadline } from '../../api/reads';

type Preview = { key: string; accept: (forecast: FinaleForecast[]) => void };

export function finaleRequests(seed: number) {
  const client = createKilovistaClient(location.origin);
  const queue: Array<() => void> = [];
  let active = 0;
  const summary = cachedReads(async (key, signal) => {
    if (active === 3) {
      await new Promise<void>((resolve) => queue.push(resolve));
    } else {
      active++;
    }
    try {
      signal.throwIfAborted();
      return await client.getCampaignFinale(key, seed, deadline(signal));
    } finally {
      const next = queue.shift();
      if (next) {
        next();
      } else {
        active--;
      }
    }
  });
  const forecast = cachedReads((key, signal) =>
    client.getCampaignFinaleForecast(key, deadline(signal)),
  );
  const days = cachedReads((key, signal) => {
    const split = key.lastIndexOf('/');
    return client.getCampaignFinaleDay(
      key.slice(0, split),
      Number(key.slice(split + 1)),
      seed,
      deadline(signal),
    );
  });

  // Two background previews leave a slot on the server for the selected plan.
  function previews(batch: Preview[]) {
    const controller = new AbortController();
    const { signal } = controller;
    const jobs = batch.values();
    async function worker() {
      for (const job of jobs) {
        if (signal.aborted) {
          break;
        }
        try {
          const data = await forecast.read(job.key, signal);
          if (!signal.aborted) {
            job.accept(data);
          }
        } catch {
          // A failed preview leaves the action available for a direct retry.
        }
      }
    }
    void worker();
    void worker();
    return () => controller.abort();
  }
  function read(key: string, signal: AbortSignal, day?: number) {
    return day ? days.read(key + '/' + day, signal) : summary.read(key, signal);
  }
  return { read, previews };
}
