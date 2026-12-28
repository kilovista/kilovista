// SPDX-FileCopyrightText: 2026 Kilovista contributors
// SPDX-License-Identifier: Apache-2.0

import { expect, it, vi } from 'vitest';
import { rules, answer } from './campaign.test-support';
import { advance, begin, initial, score, type Game } from './world-game';
import { seasonAdvice, yearAdvice, planAdvice, multipleOverloads } from './season-advice';

function result(overrides: Partial<Game['selection']> = {}) {
  const selection = { ...initial(rules), ...overrides };
  return advance(advance({ ...begin(rules, answer(selection)), selection }, 'play'), 'skip');
}
const read = (peaks: Record<string, number>) =>
  vi.fn<(key: string) => Promise<Game['plan']>>(async (key: string) => {
    const worstDraw = peaks[key] ?? 1.3;
    return { ...answer(initial(rules)), worstDraw, gridStar: worstDraw <= 1 };
  });
it('includes exact-price items and skips owned or expensive ones', async () => {
  const game = result({ owned: ['CA'] });
  game.cash = 3;
  game.rules = { ...rules, seasons: rules.seasons.map((row) => ({ ...row, income: 6 })) };
  const reader = read({ 'WINTER-half-sync-BA-CA': 1.2, 'WINTER-half-sync-BB-CA': 1.1 });
  expect(await seasonAdvice(game, reader)).toBe('BB');
  expect(reader.mock.calls.flat()).toEqual([
    'WINTER-half-sync-CA',
    'WINTER-half-sync-BA-CA',
    'WINTER-half-sync-CA-CB',
    'WINTER-half-sync-BB-CA',
    'WINTER-half-sync-BS-CA',
    'WINTER-half-spread-CA',
  ]);
});
it('resets timers and compares half charging alone', async () => {
  const game = result({ full: true, spread: true, fee: 1 });
  expect(
    await seasonAdvice(game, read({ 'WINTER-half-sync': 1.1, 'WINTER-full-sync-TA': 1.2 })),
  ).toBe('full');
});
it('skips wins, last seasons, safe baselines, failed reads and ties', async () => {
  const game = result();
  const reader = read({});
  expect(await seasonAdvice({ ...game, history: Array(3).fill({}) }, reader)).toBeUndefined();
  expect(
    await seasonAdvice({ ...game, plan: { ...game.plan, gridStar: true } }, reader),
  ).toBeUndefined();
  expect(reader).not.toHaveBeenCalled();
  expect(await seasonAdvice(game, reader)).toBeUndefined();
  expect(await seasonAdvice(game, read({ 'WINTER-half-sync': 1 }))).toBeUndefined();
  expect(await seasonAdvice(game, reader.mockRejectedValueOnce(Error()))).toBeUndefined();
});
it('finds distinct overloaded sites across draws and ignores the forecast', () => {
  const game = result();
  expect(multipleOverloads(game)).toBe(true);
  game.plan.days[2]!.sites = { ...game.plan.days[1]!.sites, A: [-1.1] };
  game.plan.days[0]!.sites.B = [2];
  expect(multipleOverloads(game)).toBe(false);
  game.plan.days[3]!.sites.B = [1.01];
  expect(multipleOverloads(game)).toBe(true);
});
it('keeps fresh advice and ticks it even when an older reminder targets this season', () => {
  const game = result();
  game.reminder = { season: game.season, code: 'TA' };
  expect(planAdvice(game)?.change).toBe('TA');
  game.selection.owned = ['TA'];
  expect(planAdvice(game)?.done).toBe(true);
  game.advice = 'BB';
  expect(planAdvice(game)).toEqual({ change: 'BB', done: false });
  game.selection.owned = ['TA', 'BB'];
  expect(planAdvice(game)?.done).toBe(true);
});
it('prefers night charging only on synchronous 22:00 demand without coordination', () => {
  const game = advance(result({ full: true }), 'next');
  const row = game.history[0]!;
  expect(row).toMatchObject({ step: 40, exporting: false, left: 8 });
  expect(yearAdvice(game)?.code).toBe('full');
  row.exporting = true;
  expect(yearAdvice(game)?.code).toBe('TA');
});
it('checks later balances until purchase and falls back to the highest peak', () => {
  const game = advance(result(), 'next');
  const row = game.history[0]!;
  const winter: Game['history'][number] = {
    ...row,
    season: 'WINTER',
    peak: 1.5,
    bought: ['CA', 'BA', 'BB'],
  };
  game.history.push(winter);
  expect(yearAdvice(game)).toEqual({ season: 'WINTER', code: 'peak', value: 1.5 });
  winter.selection = { ...row.selection, owned: ['TA'] };
  winter.bought = ['CA', 'BA', 'TA'];
  expect(yearAdvice(game)).toEqual({ season: 'AUTUMN', code: 'TA' });
  row.site = 'SUBSTATION';
  expect(yearAdvice(game)?.code).toBe('peak');
  winter.bought = [];
  expect(yearAdvice(game)).toEqual({ season: 'AUTUMN', code: 'spend', value: 8 });
  row.peak = winter.peak = 1;
  expect(yearAdvice(game)).toBeUndefined();
});
it('scores both a grid miss and a depleted reserve', () => {
  expect(score({ ...result(), cash: 1 }).stars).toEqual([false, true, false]);
});

it('checks the timer fee boundary and both coordinators', async () => {
  const game = result({ full: true });
  game.rules = { ...rules, spreadFee: 14 };
  const reader = read({ 'WINTER-full-spread': 1 });
  expect(await seasonAdvice(game, reader)).toBe('spread');
  game.cash--;
  expect(await seasonAdvice(game, reader)).toBeUndefined();
  expect(
    await seasonAdvice(result({ owned: ['CA', 'CB'] }), read({ 'WINTER-half-spread-CA-CB': 1 })),
  ).toBeUndefined();
});
it('breaks near ties by cost and keeps a larger improvement', async () => {
  const game = result({ full: true });
  const compare = (peak: number) =>
    seasonAdvice(
      game,
      read({
        'WINTER-full-sync-CB': 1.1,
        'WINTER-half-sync': peak,
        'WINTER-full-spread': 1.15,
      }),
    );
  expect(await compare(1.1000000005)).toBe('full');
  expect(await compare(1.100000002)).toBe('CB');
});
it('drops unaffordable reminders and keeps followed settings', () => {
  const game = result();
  game.reminder = { season: game.season, code: 'TA' };
  game.cash = 4;
  expect(planAdvice(game)).toBeUndefined();
  game.reminder = { season: game.season, code: 'full' };
  expect(planAdvice(game)).toMatchObject({ done: true, change: 'full' });
});

it('drops the timers hint when both coordinators hide the control', () => {
  const game = result({ owned: ['CA', 'CB'] });
  expect(planAdvice({ ...game, advice: 'spread' })).toBeUndefined();
});
