// SPDX-FileCopyrightText: 2026 Kilovista contributors
// SPDX-License-Identifier: Apache-2.0

import { planKey, type Item, type Season } from '../world-campaign';
import { balance, advance, groups, option, sites, type Game } from './world-game';

export type Change = Item | 'full' | 'spread';
export type Reminder = { season: Season } & (
  | { code: 'TA' | 'TB' | 'full' }
  | { code: 'spend' | 'peak'; value: number }
);
const items = Object.values(groups).flat();

function options(next: Game) {
  const { previous, rules, selection } = next;
  const choices: { change: Change; price: number }[] = items
    .filter((item) => !previous.includes(item))
    .map((change) => ({ change, price: rules.prices[change] }));
  if (selection.full) {
    choices.push({ change: 'full', price: 0 });
  }
  if (!previous.includes('CA') || !previous.includes('CB')) {
    choices.push({ change: 'spread', price: rules.spreadFee });
  }
  return choices.filter((row) => row.price <= next.cash - rules.reserve);
}

export async function seasonAdvice(game: Game, read: (key: string) => Promise<Game['plan']>) {
  if (game.phase !== 'result' || game.plan.gridStar) {
    return;
  }
  const next = advance(game, 'next');
  if (next.phase !== 'plan') {
    return;
  }
  try {
    const baseline = await read(planKey(next.selection));
    if (baseline.gridStar) {
      return;
    }
    const results = await Promise.all(
      options(next).map(async ({ change, price }) => {
        const plan = await read(planKey(option(next, change).candidate!));
        return { change, price, peak: plan.worstDraw };
      }),
    );
    const minimum = Math.min(...results.map((row) => row.peak));
    if (baseline.worstDraw - minimum <= 1e-9) {
      return;
    }
    return results
      .filter((row) => row.peak - minimum <= 1e-9 && row.peak < baseline.worstDraw)
      .sort((a, b) => a.price - b.price)[0]?.change;
  } catch {
    // Advice is optional. The next plan has its own retry path.
    return;
  }
}

export function multipleOverloads(game: Game) {
  return (
    sites.filter((site) =>
      game.plan.days.slice(1).some((day) => day.sites[site].some((value) => Math.abs(value) > 1)),
    ).length > 1
  );
}

export function yearAdvice({ history, rules }: Game): Reminder | undefined {
  const first = history.findIndex((row) => row.peak > 1);
  const row = history[first];
  if (!row) {
    return;
  }
  const { season, selection, site, step, exporting } = row;
  const { owned, full, spread } = selection;
  if (
    full &&
    !spread &&
    !owned.includes('CA') &&
    !owned.includes('CB') &&
    !exporting &&
    step * rules.stepMinutes === 600
  ) {
    return { season, code: 'full' };
  }
  let cash = 0;
  const left = history.map(({ bought, selection }, i) => {
    cash += rules.seasons[i]!.income - selection.fee;
    for (const item of bought) {
      cash -= rules.prices[item];
    }
    return cash;
  });
  const affordable = (item: Item) =>
    history
      .slice(first)
      .every(
        (entry, i) =>
          entry.selection.owned.includes(item) ||
          left[first + i]! >= rules.prices[item] + rules.reserve,
      );
  if (site === 'A' || site === 'B') {
    const code = `T${site}` as const;
    if (!owned.includes(code) && affordable(code)) {
      return { season, code };
    }
  }
  if (
    site === 'SUBSTATION' &&
    history
      .slice(first)
      .every((entry, i) =>
        items.some(
          (item) =>
            !entry.selection.owned.includes(item) &&
            left[first + i]! >= rules.prices[item] + rules.reserve,
        ),
      )
  ) {
    return { season, code: 'spend', value: left[first]! };
  }
  const peak = history.reduce((a, b) => (a.peak >= b.peak ? a : b));
  return { season: peak.season, code: 'peak', value: peak.peak };
}

function followed(game: Game, change: Change) {
  const { selection } = game;
  if (change === 'full') {
    return !selection.full;
  }
  if (change === 'spread') {
    return selection.spread;
  }
  return selection.owned.includes(change);
}

export function planAdvice(game: Game) {
  const { advice, reminder, selection, season, previous } = game;
  if (advice === 'spread' && selection.owned.includes('CA') && selection.owned.includes('CB')) {
    return;
  }
  if (advice) {
    return { change: advice, done: followed(game, advice) };
  }
  if (reminder && 'when' in reminder) {
    return reminder.when === season ? { rival: reminder } : undefined;
  }
  if (reminder?.season !== season) {
    return;
  }
  if ('value' in reminder) {
    return {
      reminder,
      done: reminder.code === 'spend' && selection.owned.length > previous.length,
    };
  }
  const change = reminder.code;
  const done = followed(game, change);
  if (!done && change !== 'full' && game.rules.prices[change] > balance(game)) {
    return;
  }
  return { change, reminder, done };
}
