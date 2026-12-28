// SPDX-FileCopyrightText: 2026 Kilovista contributors
// SPDX-License-Identifier: Apache-2.0

import type { FinaleSummary, FinaleDay, FinaleCause, FinaleRules } from '../../api/client';
import type { RivalAnswer, RivalPlan, RivalStatus } from '../../api/client';
import type { Item } from '../world-campaign';
import { balance, sites, type Game, type groups } from './world-game';

export type Upgrade = FinaleSummary['owned'][number];
export type Choice = Upgrade | 'full' | 'spread';
export const order: Upgrade[] = [
  'CA',
  'CB',
  'BA',
  'BB',
  'BS',
  'TA',
  'TB',
  'IA',
  'IB',
  'TS',
  'WA',
  'WB',
];
export type Tab = keyof typeof groups;
export type Trial = {
  version: string;
  stars: number;
  stored?: boolean;
  seed: number;
  seasons: RivalPlan[];
  marks?: string[];
  advice?: RivalAnswer['changes'];
  tab: Tab;
  saved?: Pick<Trial, 'added' | 'full' | 'spread'>;
  effects?: Effect[];
  last?: { site: Tab; stars: number; marked: boolean };
  rules: FinaleRules;
  owned: Item[];
  budget: number;
  prices: Record<Upgrade, number>;
  added: Upgrade[];
  full: boolean;
  spread: boolean;
  best?: number;
  summary?: FinaleSummary;
  detail?: FinaleDay;
  phase: 'plan' | 'play' | 'result' | 'day';
  number?: number;
  step: number;
  error?: 'invalid' | 'retry';
};
export function startTrial(game: Game): Trial {
  const rules = game.rules.finale;
  return {
    seed: game.seed,
    version: game.rules.version,
    stars: game.history.reduce((n, h) => n + h.count, 0),
    seasons: game.history.map(({ selection: s }) => rivalPlan(s.owned, s.full, s.fee > 0)),
    rules,
    tab: 'A',
    owned: game.selection.owned,
    budget: balance(game) + rules.grant,
    prices: { ...game.rules.prices, ...rules.prices },
    added: [],
    full: game.selection.full,
    spread: false,
    phase: 'plan',
    step: 0,
  };
}
export function equipment(s: Trial) {
  return order.filter((code) => s.owned.some((item) => item === code) || s.added.includes(code));
}
export function keyOf(s: Trial) {
  return [s.full ? 'full' : 'half', s.spread ? 'spread' : 'sync', ...equipment(s)].join('-');
}
export function funds(s: Trial) {
  return s.added.reduce((n, k) => n - s.prices[k], s.budget - (s.spread ? s.rules.spreadFee : 0));
}
export function candidate(s: Trial, k: Choice) {
  if (s.phase !== 'plan' || s.owned.some((item) => item === k)) {
    return s;
  }
  const next = {
    ...s,

    error: undefined,
    summary: undefined,
  };
  if (k === 'full' || k === 'spread') {
    next[k] = !s[k];
  } else {
    next.added = s.added.includes(k) ? s.added.filter((c) => c !== k) : [...s.added, k];
  }
  const all = equipment(next);
  if (all.includes('CA') && all.includes('CB')) {
    next.spread = false;
  }
  if (s.last?.marked) {
    next.last = { ...s.last, marked: false };
  }
  return marked(next);
}
export function choose(s: Trial, k: Choice) {
  const next = candidate(s, k);
  return funds(next) < 0 || keyOf(next) === keyOf(s) ? s : next;
}
export function finish(s: Trial): Trial {
  return { ...s, phase: 'result', best: Math.max(s.best ?? 0, s.summary!.safe) };
}
export function replan(s: Trial): Trial {
  const plan: Trial = {
    ...s,
    phase: 'plan',
    stored: undefined,
    marks: undefined,
    advice: undefined,
    number: undefined,
    detail: undefined,
    error: undefined,
  };
  if (s.phase === 'result' && s.summary) {
    plan.saved = { added: s.added, full: s.full, spread: s.spread };
    plan.effects = undefined;
    const main = target(s.summary);
    plan.last =
      main && s.summary.stars < 3
        ? { site: main.site, stars: s.summary.stars, marked: true }
        : undefined;
    if (plan.last) {
      plan.tab = plan.last.site;
    }
  }
  return plan;
}
export function reason(cause: FinaleCause) {
  const i = cause.code.charCodeAt(0) - 65;
  const kinds = ['solar', 'night', 'evening', 'day'] as const;
  return {
    site: sites[Math.floor(i / 4)],
    kind: cause.code === 'Q' ? ('departure' as const) : kinds[i % 4]!,
  };
}

export function target({ causes, safe }: Pick<FinaleSummary, 'causes' | 'safe'>) {
  const total = 1000 - safe;
  for (const site of ['A', 'B', 'SUBSTATION'] as const) {
    const matches = causes.filter((c) => reason(c).site === site);
    const count = matches.reduce((sum, c) => sum + c.count, 0);
    if (2 * count > total) {
      const leading = matches.reduce((a, b) => (a.count >= b.count ? a : b));
      return { site, count, total, kind: reason(leading).kind };
    }
  }
}

export function guidance(s: Trial) {
  const site = s.phase === 'plan' ? s.last?.site : s.summary && target(s.summary)?.site;
  if (!site) {
    return;
  }
  const owned = equipment(s);
  const missing = order.filter(
    (k) =>
      !owned.includes(k) &&
      (site === 'SUBSTATION' ? k === 'TS' || k === 'WA' || k === 'WB' : place(k) === site),
  );
  const refund =
    missing.length > 0 && missing.every((k) => funds(candidate({ ...s, phase: 'plan' }, k)) < 0);
  return { site, missing, refund };
}

export function returnPurchases(s: Trial): Trial {
  return marked({
    ...s,
    added: [],
    summary: undefined,
    error: undefined,
    last: s.last && { ...s.last, marked: false },
  });
}
export const seasons = ['AUTUMN', 'WINTER', 'SPRING', 'SUMMER'] as const;
type Effect = { code: Upgrade; delta?: number };
export function zeroCount(rows: Trial['effects']) {
  return rows?.filter(({ delta }) => delta === 0).length ?? 0;
}
export async function effects(s: Trial, read: (key: string) => Promise<FinaleSummary | FinaleDay>) {
  const rows = await Promise.all(
    s.added.map(async (code): Promise<Effect> => {
      const added = s.added.filter((item) => item !== code);
      try {
        const other = await read(keyOf({ ...s, added }));
        if (typeof other.safe === 'number') {
          return { code, delta: s.summary!.safe - other.safe };
        }
      } catch {
        // A missing comparison must not hide the purchase or invalidate the result.
      }
      return { code };
    }),
  );
  return rows.sort((a, b) => (b.delta ?? -Infinity) - (a.delta ?? -Infinity));
}

export function rivalPlan(items: string[], full: boolean, spread: boolean): RivalPlan {
  return { items, night: full ? 'full' : 'half', timers: spread ? 'spread' : 'sync' };
}
export function place(item: string): Tab | undefined {
  if (item === 'night' || item === 'full' || item === 'spread') {
    return;
  }
  return item.endsWith('S') ? 'SUBSTATION' : item.endsWith('A') ? 'A' : 'B';
}
export function advised(s: Trial, a: Pick<RivalAnswer, 'changes' | 'dominant'>) {
  const advice = a.dominant ? a.changes.slice(0, 1) : a.changes;
  const plan = replan(s);
  return marked({
    ...plan,
    last: undefined,
    advice,
    tab: advice.map((c) => place(c.item)).find(Boolean) ?? plan.tab,
  });
}
function marked(plan: Trial): Trial {
  if (!plan.advice) {
    return plan;
  }
  const owned = equipment(plan);
  const marks = plan.advice.flatMap(({ item, enabled }) => {
    const choice = item === 'night' ? 'full' : item;
    const set =
      choice === 'full' || choice === 'spread' ? plan[choice] : owned.includes(choice as Upgrade);
    return set === enabled ? [] : [choice];
  });
  if (plan.advice.length > 1 && plan.saved) {
    // Additional edits must be undone before the forecast matches the rival.
    const original = plan.saved;
    const edits: Choice[] = order.filter(
      (k) => original.added.includes(k) !== plan.added.includes(k),
    );
    for (const k of ['full', 'spread'] as const) {
      if (original[k] !== plan[k]) {
        edits.push(k);
      }
    }
    const suggested = plan.advice.map(({ item }) => (item === 'night' ? 'full' : item));
    marks.push(...edits.filter((k) => !suggested.includes(k)));
  }
  const coordinated = owned.includes('CA') && owned.includes('CB');
  return { ...plan, marks: coordinated ? marks.filter((k) => k !== 'spread') : marks };
}
export function dot(a: string, b: string) {
  return a === '.' ? (b === '.' ? 'both' : 'youOnly') : b === '.' ? 'rivalOnly' : 'missed';
}
export function chips(a: RivalAnswer) {
  return { visible: a.changes.slice(0, 3), more: Math.max(0, a.changes.length - 3) };
}
export function raceProgress(state: Pick<RivalStatus, 'round' | 'done' | 'total'>) {
  return Math.min(1, (state.round - 1 + state.done / Math.max(1, state.total)) / 3);
}
