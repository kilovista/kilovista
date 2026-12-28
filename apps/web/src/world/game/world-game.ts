// SPDX-FileCopyrightText: 2026 Kilovista contributors
// SPDX-License-Identifier: Apache-2.0

import type { Change, Reminder } from './season-advice';
import type { CampaignRules as Rules, CampaignPlan as Plan, RivalChange } from '../../api/client';
import { planKey, type Item, type Season, type Selection } from '../world-campaign';

export type Day = Plan['days'][number];
export type Site = keyof Day['sites'];
export const groups = {
  A: ['CA', 'BA', 'TA', 'IA'],
  B: ['CB', 'BB', 'TB', 'IB'],
  SUBSTATION: ['BS'],
} as const;

export type Game = {
  seed: number;
  advice?: Change | null;
  reminder?: Reminder | RivalChange;
  rules: Rules;
  season: Season;
  cash: number;
  previous: readonly Item[];
  plan: Plan;
  phase: 'plan' | 'play' | 'result' | 'final';
  selection: Selection;
  error?: 'retry' | 'invalid';
  history: {
    season: Season;
    selection: Selection;
    bought: Item[];
    count: number;
    left: number;
    step: number;
    exporting: boolean;
    peak: number;
    site: Site;
    bill: number;
  }[];
  frame: number;
  watching?: number;
};

export function initial(rules: Rules): Selection {
  return { season: rules.seasons[0]!.season, owned: [], full: false, spread: false, fee: 0 };
}

export function begin(rules: Rules, plan: Plan): Game {
  return {
    seed: 1,
    rules,
    plan,
    season: rules.seasons[0]!.season,
    selection: initial(rules),
    cash: rules.seasons[0]!.income,
    previous: [],
    history: [],
    phase: 'plan',
    frame: 0,
  };
}

export function ready(game: Game) {
  return planKey(game.selection) === planKey(game.plan);
}

type Choice = Item | 'full' | 'spread';
export type Action =
  | Choice
  | 'retry'
  | 'play'
  | 'skip'
  | 'next'
  | 'again'
  | 'watch'
  | { scrub: number }
  | number;

export function balance(game: Game, plan = game.selection) {
  return plan.owned.reduce(
    (cash, item) => cash - (game.previous.includes(item) ? 0 : game.rules.prices[item]),
    game.cash - plan.fee,
  );
}

export function option(game: Game, choice: Choice) {
  const { selection: plan, rules, previous, season } = game;
  let { owned, full, spread } = plan;
  if (choice === 'full') {
    full = !full;
  } else if (choice === 'spread') {
    spread = !spread;
  } else {
    if (previous.includes(choice)) {
      return { missing: 0 };
    }
    owned = owned.includes(choice) ? owned.filter((item) => item !== choice) : [...owned, choice];
  }
  const coordinated = owned.includes('CA') && owned.includes('CB');
  const fee = spread && !coordinated ? rules.spreadFee : 0;
  const candidate = { season, owned, full, spread, fee };
  const missing = Math.max(0, -balance(game, candidate));
  return { missing, candidate };
}

export function score(game: Game) {
  const { plan, rules } = game;
  if (!ready(game)) {
    throw new Error('Waiting for current plan');
  }
  const left = balance(game);
  const stars = [plan.gridStar, plan.carsStar, left >= rules.reserve];
  const draws = plan.days.slice(1);
  const worst = draws.reduce((a, b) => (a.worstRelativeLoading >= b.worstRelativeLoading ? a : b));
  const cars = draws.reduce((a, b) =>
    a.carsTotal - a.carsReady >= b.carsTotal - b.carsReady ? a : b,
  );
  const goals = stars.filter(Boolean).length;
  return { left, stars, worst, cars, count: plan.gridStar ? goals : Math.min(goals, 1) };
}

export function advance(game: Game, action: Action): Game {
  const { phase, rules } = game;
  if (phase === 'play') {
    return advanceReplay(game, action);
  }
  if (phase === 'final') {
    return action === 'again' ? begin(rules, game.plan) : game;
  }
  if (phase === 'result') {
    return action === 'next'
      ? nextSeason({ ...game, watching: undefined })
      : advanceMoment(game, action);
  }
  if (action === 'retry') {
    return { ...game, error: undefined };
  }
  if (action === 'play') {
    if (!ready(game)) {
      return game;
    }
    return { ...game, phase: 'play', advice: undefined, frame: 0 };
  }
  if (
    typeof action !== 'string' ||
    action === 'watch' ||
    action === 'skip' ||
    action === 'next' ||
    action === 'again'
  ) {
    return game;
  }
  const { candidate, missing } = option(game, action);
  return candidate && !missing ? { ...game, selection: candidate, error: undefined } : game;
}

export function momentWindow(game: Game) {
  const { worst } = score(game);
  const radius = Math.round(120 / game.rules.stepMinutes);
  const start = Math.max(0, worst.worstStep - radius);
  const end = Math.min(worst.sites.A.length - 1, worst.worstStep + radius);
  return { start, end, worst };
}

function advanceMoment(game: Game, action: Action): Game {
  const { start, end, worst } = momentWindow(game);
  if (action === 'watch') {
    return { ...game, frame: start, watching: (game.watching ?? 0) + 1 };
  }
  if (typeof action === 'object') {
    return { ...game, frame: Math.max(start, Math.min(end, action.scrub)), watching: undefined };
  }
  if (game.watching && typeof action === 'number') {
    const frame = start + action;
    if (frame > end) {
      return { ...game, frame: worst.worstStep, watching: undefined };
    }
    return frame === game.frame ? game : { ...game, frame };
  }
  return game;
}

function nextSeason(game: Game): Game {
  const { plan, rules } = game;
  const { left, count, worst } = score(game);
  const bought = plan.owned.filter((item) => !game.previous.includes(item));
  const history = [
    ...game.history,
    {
      season: game.season,
      selection: game.selection,
      bought,
      count,
      left,
      step: worst.worstStep,
      exporting: worst.sites[worst.worstSite][worst.worstStep]! < 0,
      peak: worst.worstRelativeLoading,
      site: worst.worstSite,
      bill: plan.bill,
    },
  ];
  const next = rules.seasons[history.length];
  if (!next) {
    return { ...game, history, phase: 'final' };
  }
  return {
    ...game,
    history,
    season: next.season,
    cash: left + next.income,
    previous: plan.owned,
    selection: { season: next.season, owned: plan.owned, full: plan.full, spread: false, fee: 0 },
    phase: 'plan',
    frame: 0,
  };
}

function advanceReplay(game: Game, action: Action): Game {
  const { plan, rules } = game;
  if (
    action === 'skip' ||
    (typeof action === 'number' && action >= rules.draws.length * plan.days[0]!.sites.A.length)
  ) {
    return { ...game, phase: 'result', frame: score(game).worst.worstStep };
  }
  return typeof action === 'number' ? { ...game, frame: action } : game;
}

export const sites: Site[] = ['A', 'B', 'BLOCK', 'SUBSTATION'];

export function replay(game: Game) {
  const steps = game.plan.days[0]!.sites.A.length;
  return { index: Math.floor(game.frame / steps) + 1, step: game.frame % steps, steps };
}

export function maximum(day: Pick<Day, 'sites'>, step: number) {
  const value = (site: Site) => Math.abs(day.sites[site][step]!);
  const site = sites.reduce((a, b) => (value(a) >= value(b) ? a : b));
  return { site, ratio: value(site), step, exporting: day.sites[site][step]! < 0 };
}

export function elapsed(game: Game) {
  const { index, step, steps } = replay(game);
  const days = game.plan.days.slice(1, index + 1).map((day, i) => {
    const end = i + 1 === index ? step : steps - 1;
    let peak = maximum(day, 0);
    for (let j = 1; j <= end; j++) {
      const sample = maximum(day, j);
      if (sample.ratio > peak.ratio) {
        peak = sample;
      }
    }
    return { ...peak, index: i + 1, end };
  });
  return { days, worst: days.reduce((a, b) => (a.ratio >= b.ratio ? a : b)) };
}
