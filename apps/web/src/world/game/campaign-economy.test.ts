// SPDX-FileCopyrightText: 2026 Kilovista contributors
// SPDX-License-Identifier: Apache-2.0

import { afterEach, expect, it, vi } from 'vitest';
import examples from '../../../../../validation/cases/campaign/1.0.0/economy.json';
import type { CampaignItem, CampaignSeason } from '../../api/client';
import { answer, rules } from './campaign.test-support';
import { funds, rivalPlan } from './finale-state';
import { replayYear, type Source } from './year-replay';

afterEach(() => vi.unstubAllGlobals());

const source: Source = {
  rules: {
    ...rules,
    prices: examples.prices,
    seasons: rules.seasons.map((row, i) => ({ ...row, income: examples.income[i]! })),
    spreadFee: examples.spreadFee,
    reserve: examples.reserve,
    finale: {
      ...rules.finale,
      grant: examples.grant,
      prices: examples.extra,
      spreadFee: examples.finaleFee,
    },
  },
  cached: () => undefined,
  read: async (key) => {
    const [season, night, timers, ...items] = key.split('-');
    const spread = timers === 'spread';
    const fee = spread ? examples.spreadFee : 0;
    return {
      ...answer({
        owned: items as CampaignItem[],
        full: night === 'full',
        season: season as CampaignSeason,
        spread,
        fee,
      }),
      fee,
    };
  },
};

function request(plans: string[]) {
  const rounds = plans.map((key) => {
    const [timers, ...items] = key.split('-');
    return rivalPlan(items, false, timers === 'spread');
  });
  return { seed: 1, seasons: rounds.slice(0, 4), finale: rounds[4]! };
}

it.each(examples.valid)('replays the engine balances for $plans', async ({ plans, cash }) => {
  const transport = vi.fn<typeof fetch>(async () =>
    Response.json({
      safe: 1000,
      days: '.'.repeat(1000),
      causes: [],
      stars: 3,
      forecast: [],
    }),
  );
  vi.stubGlobal('fetch', transport);
  const replay = await replayYear(source, request(plans));
  expect(replay).toBeDefined();
  const { game, trial } = replay!;
  expect([...game.history.map((step) => step.left), funds(trial)]).toEqual(cash);
  expect(transport).toHaveBeenCalledOnce();
});

it.each(examples.invalid)(
  'rejects invalid $field purchases before scoring $plans',
  async ({ plans }) => {
    const transport = vi.fn<typeof fetch>();
    vi.stubGlobal('fetch', transport);
    await expect(replayYear(source, request(plans))).resolves.toBeUndefined();
    expect(transport).not.toHaveBeenCalled();
  },
);
