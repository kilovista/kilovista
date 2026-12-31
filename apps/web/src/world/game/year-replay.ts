// SPDX-FileCopyrightText: 2026 Kilovista contributors
// SPDX-License-Identifier: Apache-2.0

import {
  createKilovistaClient,
  type FinaleChange,
  type RivalRequest,
  type RivalPlan,
} from '../../api/client';
import { planKey, type Item, type loadCampaign } from '../world-campaign';
import { validYearPlans } from './campaign-input';
import { balance, advance, begin, initial } from './world-game';
import {
  rivalPlan,
  effects,
  finish,
  funds,
  startTrial,
  keyOf,
  order,
  seasons,
  type Trial,
} from './finale-state';
import { deadline } from '../../api/reads';
import type { Year } from './year-store';

export type Source = Awaited<ReturnType<typeof loadCampaign>>;
export const api = (signal?: AbortSignal) =>
  createKilovistaClient(location.origin, (url, options) =>
    fetch(url, {
      ...options,
      signal: deadline(
        signal ?? options?.signal ?? undefined,
        typeof url === 'string' && url.endsWith('/advice') ? 30000 : 15000,
      ),
    }),
  );
function settings(p: RivalPlan) {
  return { full: p.night === 'full', spread: p.timers === 'spread' };
}
export async function replayYear({ rules, read }: Source, y: RivalRequest, signal?: AbortSignal) {
  if (!validYearPlans(y)) {
    return;
  }
  let game = { ...begin(rules, await read(planKey(initial(rules)), signal)), seed: y.seed };
  for (const p of y.seasons) {
    const selection = {
      season: game.season,
      owned: p.items as Item[],
      ...settings(p),
      fee: p.timers === 'spread' ? rules.spreadFee : 0,
    };
    if (balance(game, selection) < 0) {
      return;
    }
    const plan = await read(planKey(selection), signal);
    game = advance({ ...game, selection, plan, phase: 'result' }, 'next');
  }
  const trial: Trial = {
    ...startTrial(game),
    ...settings(y.finale),
    phase: 'result',
    added: order.filter(
      (k) => y.finale.items.includes(k) && !game.selection.owned.some((item) => item === k),
    ),
  };
  if (funds(trial) < 0) {
    return;
  }
  trial.summary = await api(signal).getCampaignFinale(keyOf(trial), y.seed);
  signal?.throwIfAborted();
  return { game, trial: finish(trial) };
}

function finaleKey(p: RivalPlan) {
  return [p.night, p.timers, ...order.filter((k) => p.items.includes(k))].join('-');
}
// Gross rescues omit newly unsafe days. Only a trade-off needs a second read.
export async function changedDays(y: Year, change: FinaleChange | null, client = api()) {
  if (!change || change.gain === change.days.length) {
    return;
  }
  const enabled = (item: string, original: boolean) =>
    change.changes.find((c) => c.item === item)?.enabled ?? original;
  const items = order.filter((k) => enabled(k, y.finale.items.includes(k)));
  const full = enabled('night', y.finale.night === 'full');
  const spread =
    enabled('spread', y.finale.timers === 'spread') &&
    !(items.includes('CA') && items.includes('CB'));
  return (await client.getCampaignFinale(finaleKey(rivalPlan(items, full, spread)), y.seed)).days;
}
export function difference(newer: Year, older: Year) {
  const gap = Math.abs(newer.safe - older.safe);
  const [better, worse] = newer.safe >= older.safe ? [newer, older] : [older, newer];
  const saved = Array.from(better.days, (_, i) => i).filter(
    (i) => better.days[i] === '.' && worse.days[i] !== '.',
  );
  return { gap, tie: gap <= 5, better, worse, saved };
}
export async function compare(newer: Year, old: Year, client = api()) {
  const { safe, days } = await client.getCampaignFinale(finaleKey(old.finale), newer.seed);
  const older = { ...old, safe, days, seed: newer.seed };
  const diff = difference(newer, older);
  const { better, worse, saved, tie } = diff;
  const result = { ...diff, older, newer, rescored: old.safe !== safe };
  let credit: { item: string; season: (typeof seasons)[number]; days: number[] } | undefined;
  if (!tie) {
    const p = better.finale;
    for (const item of p.items.filter((k) => !worse.finale.items.includes(k))) {
      const without = { ...p, items: p.items.filter((k) => k !== item) };
      try {
        const check = await client.getCampaignFinale(finaleKey(without), newer.seed);
        const group = largestGroup(saved, check.days);
        if (group && group.days.length > (credit?.days.length ?? 0)) {
          credit = { item, ...group };
        }
      } catch {
        return { ...result, credit: undefined };
      }
    }
  }
  return { ...result, credit };
}
function largestGroup(saved: number[], without: string) {
  const lost = saved.filter((i) => without[i] !== '.');
  return seasons
    .map((season, s) => ({ season, days: lost.filter((i) => i % 4 === s) }))
    .filter((g) => g.days.length > 5 && g.days.length * 2 >= saved.length)
    .sort((a, b) => b.days.length - a.days.length)[0];
}
export async function challengeTrial(trial: Trial, signal?: AbortSignal) {
  const client = api(signal);
  return {
    ...finish(trial),
    effects: await effects(trial, (key) => client.getCampaignFinale(key, trial.seed)),
  };
}
