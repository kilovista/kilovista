// SPDX-FileCopyrightText: 2026 Kilovista contributors
// SPDX-License-Identifier: Apache-2.0
// @vitest-environment node

import { checkHints } from '../world/game/case-hint.test-support';
import { expect, test } from 'vitest';
import {
  createKilovistaClient,
  type CampaignWeather,
  type CaseError,
  type RivalAdvice,
  type RivalError,
  type FinaleSummary,
  type FinaleDay,
  type RivalRequest,
  type RivalAccepted,
  type RivalStatus,
} from '../api/client';

const base = import.meta.env.VITE_KILOVISTA_API_BASE_URL;

test.skipIf(!base)(
  'rival replays progress and returns a ranked game',
  async () => {
    const api = createKilovistaClient(base);
    const plan: RivalRequest['finale'] = { items: [], night: 'half', timers: 'sync' };
    const request: RivalRequest = { seed: 1, seasons: [plan, plan, plan, plan], finale: plan };
    const key = crypto.randomUUID();
    const receipt: RivalAccepted = await api.submitRival(request, key);
    expect(await api.submitRival(request, key)).toEqual(receipt);
    await expect(api.submitRival({ ...request, seed: 2 }, key)).rejects.toMatchObject({
      status: 409,
    });
    const events = api.streamRivalProgress(receipt.id);
    const first = await events.next();
    await events.return(undefined);
    expect(first.value?.data.status).toBe('queued');
    let last;
    for await (const event of api.streamRivalProgress(receipt.id, first.value?.id)) {
      last = event;
    }
    expect(last?.data.status).toBe('completed');
    const future = receipt.id + ':' + Number.MAX_SAFE_INTEGER;
    const resets = api.streamRivalProgress(receipt.id, future);
    const reset = await resets.next();
    expect(reset.value).toMatchObject({
      id: last?.id,
      data: { kind: 'reset', resetReason: 'SERVER_RESTARTED', terminal: true },
    });
    expect((await resets.next()).done).toBe(true);
    const resumed = api.streamRivalProgress(receipt.id, reset.value?.id);
    expect((await resumed.next()).done).toBe(true);
    const status: RivalStatus = await api.getRival(receipt.id);
    expect(status.answer?.game.seasons).toHaveLength(4);
    expect(status.done).toBe(status.total);
  },
  150_000,
);

test.skipIf(!base)('finale replays the second day and forecasts the autumn peak', async () => {
  const api = createKilovistaClient(base);
  const plan = 'half-spread-CA-BB-TS-WA';
  const { finale } = await api.getCampaignRules();
  const summary: FinaleSummary = await api.getCampaignFinale(plan, 1);
  expect(summary.days).toHaveLength(finale.days);
  expect(summary.owned).toEqual(['CA', 'BB', 'TS', 'WA']);
  expect(summary.forecast[0]?.sites.A).toBeGreaterThan(1);
  const reading: FinaleDay = await api.getCampaignFinaleDay(plan, 2, 1);
  expect(reading).toMatchObject({ season: 'WINTER', safe: false, code: 'C' });
  expect(reading.code).toBe(summary.days[1]);
  expect(reading.day.sites.A).toHaveLength(96);
  expect(reading.day.worstSite).toBe('A');
});

test.skipIf(!base)(
  'saved years use the same rules for weather and advice',
  async () => {
    const api = createKilovistaClient(base);
    const { version } = await api.getCampaignRules();
    const weather: CampaignWeather = await api.getCampaignWeather(7);
    expect(weather.version).toBe(version);
    expect(weather.temperatureC).toHaveLength(1000);
    expect(weather.sun).toHaveLength(1000);
    const plan: RivalRequest['finale'] = { items: [], night: 'half', timers: 'sync' };
    const game: RivalRequest = {
      seed: 7,
      seasons: [plan, plan, plan, plan],
      finale: plan,
    };
    const error: RivalError = { code: 'campaign-rival-invalid', season: 'SEED' };
    await expect(api.getRivalAdvice({ ...game, seed: 1.5 })).rejects.toMatchObject({
      status: 400,
      body: error,
    });
    const advice: RivalAdvice = await api.getRivalAdvice(game);
    expect(advice.version).toBe(version);
    expect(advice.change?.gain).toBe(advice.best);
    expect(advice.change?.changes[0]?.when).toBe('FINALE');
  },
  30_000,
);

test.skipIf(!base)(
  'applying advice reproduces its exact gain',
  async () => {
    const api = createKilovistaClient(base);
    const plan: RivalRequest['finale'] = { items: [], night: 'half', timers: 'sync' };
    const seed = 7;
    const advice = await api.getRivalAdvice({
      seed,
      seasons: [plan, plan, plan, plan],
      finale: plan,
    });
    const before = await api.getCampaignFinale('half-sync', seed);
    expect(advice.change?.changes).toEqual([{ item: 'spread', enabled: true, when: 'FINALE' }]);
    const after = await api.getCampaignFinale('half-spread', seed);
    expect(after.safe - before.safe).toBe(advice.change!.gain);
    expect(
      advice.change!.days.every((n) => before.days[n - 1] !== '.' && after.days[n - 1] === '.'),
    ).toBe(true);
  },
  30000,
);

test.skipIf(!base)('resident cases return every plan in one request', async () => {
  const api = createKilovistaClient(base);
  const ids = await api.listCases();
  expect(ids).toEqual([
    'eight-cars',
    'before-the-frost',
    'east-west-roof',
    'dearest-quarter-hour',
    'nurse-on-call',
  ]);
  const cases = await Promise.all(ids.map((id) => api.getCase(id)));
  for (const [index, data] of cases.entries()) {
    expect(data.id).toBe(ids[index]);
    checkHints(data);
    expect(data.settings).toHaveLength(2);
    expect(data.goals).toHaveLength(3);
    expect(data.choices).toHaveLength(
      data.settings[0]!.values.length * data.settings[1]!.values.length,
    );
    for (const choice of data.choices) {
      expect(choice.scores).toHaveLength(3);
      for (const score of choice.scores) {
        expect(score.cause === null).toBe(score.earned);
      }
      for (const row of Object.values(choice.series)) {
        expect(row).toHaveLength(data.endStep - data.startStep);
      }
    }
  }
  const block = cases[0]!;
  const losses = block.choices.flatMap((c) =>
    c.scores.flatMap((s) => (s.cause ? [s.cause.key] : [])),
  );
  expect(new Set(losses)).toEqual(new Set(['priority', 'shared', 'late', 'overload', 'expensive']));
  expect(block.choices.filter((c) => c.scores.every((s) => s.earned))).toMatchObject([
    { positions: [3, 3] },
  ]);
  expect(block.choices[24]?.scores[1]?.cause).toEqual({
    key: 'priority',
    step: 70,
    amount: 15480,
    subject: 6,
  });
  await expect(api.getCase('unknown')).rejects.toMatchObject({
    status: 404,
    body: {
      code: 'case-not-found',
    } satisfies CaseError,
  });
});
