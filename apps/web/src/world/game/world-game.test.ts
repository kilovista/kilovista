// SPDX-FileCopyrightText: 2026 Kilovista contributors
// SPDX-License-Identifier: Apache-2.0

import { expect, it } from 'vitest';
import { hardDay, rules as campaign } from './campaign.test-support';
import { planKey } from '../world-campaign';
import type { CampaignPlan, CampaignRules } from '../../api/client';
import {
  begin,
  advance,
  score,
  option,
  elapsed,
  initial,
  ready,
  type Game,
  type Action,
} from './world-game';

// Prices and outcomes from worldCampaignTable, seed 2026.
const rules: CampaignRules = {
  version: '1',
  finale: campaign.finale,
  prices: { CA: 30, CB: 30, BA: 30, BB: 30, BS: 30, TA: 50, TB: 50, IA: 50, IB: 50 },
  seasons: (['AUTUMN', 'WINTER', 'SPRING', 'SUMMER'] as const).map((season, i) => ({
    season,
    income: i ? 47 : 88,
    cars: 0,
    pumps: 0,
    panels: 0,
    start: '',
  })),
  reserve: 2,
  spreadFee: 2,
  reverseLimit: 0.7,
  nightShares: [0.5, 1],
  timeZone: 'Europe/Warsaw',
  stepMinutes: 15,
  draws: ['ordinary', 'cold-or-cloudy', 'sunny-long-trips'],
};
// Seed 2026 draw peaks and seasonal bills, rounded as in the table.
const outcomes: Record<string, [number, number]> = {
  'AUTUMN-half-sync': [1.0236, 19013.97],
  'WINTER-half-sync': [1.3033, 30337.4],
  'SPRING-half-sync': [1.0206, 12153.53],
  'SUMMER-half-sync': [1.1224, 12533.91],
  'AUTUMN-half-sync-BA-TB': [0.8948, 21496.69],
  'WINTER-full-spread-BA-CA-TB': [0.9305, 31868.75],
  'SPRING-half-sync-BA-CA-IA-TB': [0.9781, 14632.13],
  'SPRING-half-sync-BA-CA-TB': [0.9781, 14632.13],
  'SUMMER-half-sync-BA-CA-IA-TB': [1, 15079.72],
  'SUMMER-half-sync-BA-CA-TA-TB': [0.8228, 18279.72],
};

function sample(selection = initial(rules)): CampaignPlan {
  const [worstDraw, bill] = outcomes[planKey(selection)] ?? [1.2, 0];
  const day = {
    sites: { A: [0, 0], B: [0, 0], BLOCK: [0, 0], SUBSTATION: [0, 0] },
    worstSite: 'A' as const,
    worstStep: 0,
    worstRelativeLoading: worstDraw,
    carsReady: 1,
    carsTotal: 1,
    bill: { energy: 0, batteryEnergy: 0, network: 0, lostSolar: 0, total: 0 },
    charge: {},
    curtailedKwh: 0,
  };
  return {
    ...selection,
    hardDay,
    days: [day, day, day, day],
    forecast: 0.9,
    worstDraw,
    reason: null,
    gridStar: worstDraw <= 1,
    carsStar: true,
    bill,
  };
}
const autumn = begin(rules, sample());
function update(game: Game, action: Action) {
  const next = advance(game, action);
  if (ready(next)) {
    return next;
  }
  return { ...next, plan: sample(next.selection) };
}
const play = (game: Game, ...actions: Action[]) => actions.reduce<Game>(update, game);

it.each(['IA', 'TA', 'none'] as const)('plays a year ending with %s', (item) => {
  const buy = item !== 'none';
  let game = autumn;
  const actions: Action[][] = buy
    ? [
        ['BA', 'TB'],
        ['CA', 'full', 'spread'],
        item === 'IA' ? ['full', 'IA'] : ['full'],
        item === 'TA' ? ['TA'] : [],
      ]
    : [[], [], [], []];
  const balances = buy ? [8, 23, item === 'IA' ? 20 : 70, 67] : [88, 135, 182, 229];
  for (const [i, choices] of actions.entries()) {
    game = play(game, ...choices, 'play', 'skip');
    expect(outcomes[planKey(game.plan)]).toBeDefined();
    expect(score(game).left).toBe(balances[i]);
    expect(game.selection.spread).toBe(buy && i === 1);
    game = update(game, 'next');
  }
  expect(game.phase).toBe('final');
  expect(game.history.map((row) => row.count)).toEqual(Array(4).fill(buy ? 3 : 1));
  expect(update(game, 'again')).toEqual(autumn);
});

it('blocks play while controls differ from the last answer', () => {
  const pending = advance(autumn, 'BA');
  expect(advance(pending, 'play')).toBe(pending);
  expect(() => score(pending)).toThrow('Waiting for current plan');
});

it('allows undo, charges the actual timer fee and locks the plan on play', () => {
  const spread = update(autumn, 'spread');
  expect(score(spread).left).toBe(autumn.cash - rules.spreadFee);
  expect(play(spread, 'CA', 'CB').plan.fee).toBe(0);
  expect(play(spread, 'BA', 'BA', 'spread')).toEqual(autumn);
  const locked = play(spread, 'BA', 'play');
  expect(advance(locked, 'BA')).toBe(locked);
  const winter = play(locked, 'skip', 'next');
  expect(winter.cash).toBe(autumn.cash - rules.spreadFee - rules.prices.BA + 47);
  expect(winter.plan.fee).toBe(0);
});

it('carries assets, scores the reserve inclusively and blocks unaffordable purchases', () => {
  const result = play(autumn, 'BA', 'TB', 'play', 'skip');
  expect(score(result).count).toBe(3);
  const winter = update(result, 'next');
  expect(winter.previous).toEqual(['BA', 'TB']);
  expect(advance(winter, 'BA')).toBe(winter);
  const plan = update(winter, 'CA');
  expect(option(plan, 'TA').missing).toBe(rules.prices.TA - score(plan).left);
  expect(advance(plan, 'TA')).toBe(plan);
  const cash = rules.prices.CA + rules.reserve;
  expect(score({ ...plan, cash }).stars[2]).toBe(true);
  expect(score({ ...plan, cash: cash - 1 }).stars[2]).toBe(false);
});

it('finds the stress overload behind the safe no-purchase forecast', () => {
  expect(autumn.plan.forecast).toBeLessThan(1);
  expect(score(autumn).worst.worstRelativeLoading).toBeGreaterThan(1);
  expect(score(autumn).stars[0]).toBe(false);
});

it('keeps future overloads out of replay and retains earlier peaks', () => {
  const game = advance(autumn, 'play');
  const trace = game.plan.days[1]!.sites.B;
  const original = trace[1]!;
  try {
    trace[1] = -3;
    expect(elapsed(game).worst.ratio).toBeLessThan(3);
    expect(elapsed(advance(game, 1)).worst).toMatchObject({ site: 'B', ratio: 3, step: 1 });
    const later = elapsed(advance(game, trace.length));
    expect(later.days).toHaveLength(2);
    expect(later.worst.index).toBe(1);
  } finally {
    trace[1] = original;
  }
});
