// SPDX-FileCopyrightText: 2026 Kilovista contributors
// SPDX-License-Identifier: Apache-2.0

import { validItems, seasons } from '../world/game/campaign-input';
import type { Trial } from '../world/game/finale-state';
import type { Game } from '../world/game/world-game';

export type Run = { key: string; game: Game; trial: Trial };
export type Screen = 'start' | 'first' | 'welcome' | 'game' | 'years' | 'archive';
type Entry = {
  screen?: Screen;
  riverside?: string;
  freePlay?: boolean;
  fromRiverside?: boolean;
  listDepth?: number;
  archiveDepth?: number;
  depth?: number;
  stage?: 'plan' | 'result' | 'day' | 'rival';
  number?: number;
  attempt?: Trial;
  watched?: Trial;
  resume?: Run;
};

const empty: Entry = Object.freeze({});
const screens = new Set<unknown>(['start', 'first', 'welcome', 'game', 'years', 'archive']);
const stages = new Set<unknown>(['plan', 'result', 'day', 'rival']);

function object(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function integer(value: unknown, min: number, max: number): value is number {
  return typeof value === 'number' && Number.isInteger(value) && value >= min && value <= max;
}

type Guard = (value: unknown) => boolean;
const bool: Guard = (value) => typeof value === 'boolean';
const text: Guard = (value) => typeof value === 'string';
const season: Guard = (value) => seasons.some((key) => key === value);
const day: Guard = (value) => integer(value, 1, 1000);
const seed: Guard = (value) => integer(value, 1, 2147483647);
const tab: Guard = (value) => value === 'A' || value === 'B' || value === 'SUBSTATION';
const site: Guard = (value) => value === 'BLOCK' || tab(value);

function optional(check: Guard): Guard {
  return (value) => value === undefined || check(value);
}
function list(check: Guard, length?: number): Guard {
  return (value) =>
    Array.isArray(value) &&
    (length === undefined || value.length === length) &&
    Array.from<unknown>(value).every(check);
}
function fields(shape: Record<string, Guard>): Guard {
  const entries = Object.entries(shape);
  return (value) => object(value) && entries.every(([key, check]) => check(value[key]));
}

const settings = { full: bool, spread: bool };
const selection = fields({ ...settings, owned: validItems, season, fee: Number.isFinite });
const seasonPlan = fields({
  items: validItems,
  night: (v) => v === 'half' || v === 'full',
  timers: (v) => v === 'sync' || v === 'spread',
});
const summary = fields({
  safe: (v) => integer(v, 0, 1000),
  days: (v) => typeof v === 'string' && /^[.A-Q]{1000}$/.test(v),
  stars: (v) => integer(v, 0, 3),
  causes: list(fields({ code: text, count: Number.isFinite })),
  forecast: list(fields({ season, sites: object })),
});
const rules = fields({
  prices: object,
  grant: Number.isFinite,
  spreadFee: Number.isFinite,
  starLimits: list(Number.isFinite, 3),
});
const trial = fields({
  ...settings,
  seed,
  tab,
  rules,
  version: text,
  owned: validItems,
  added: (items) => validItems(items, true),
  seasons: list(seasonPlan, seasons.length),
  prices: object,
  budget: Number.isFinite,
  step: Number.isFinite,
  phase: (v) => v === 'plan' || v === 'play' || v === 'result' || v === 'day',
  summary: optional(summary),
  number: optional(day),
  effects: optional(list(fields({ code: text, delta: optional(Number.isFinite) }))),
  marks: optional(list(text)),
  advice: optional(list(fields({ item: text, when: text, enabled: bool }))),
});
const trace: Guard = (v) => Array.isArray(v) && v.length === 96;
const sites = fields({ A: trace, B: trace, BLOCK: trace, SUBSTATION: trace });
const reading = fields({
  sites,
  charge: object,
  worstSite: site,
  worstStep: (v) => integer(v, 0, 95),
  bill: object,
});
const result = fields({ season, selection, bought: validItems, site, count: Number.isFinite });
const game = fields({
  rules: fields({
    version: text,
    prices: object,
    finale: rules,
    seasons: list(fields({ season, income: Number.isFinite }), seasons.length),
    draws: list(text, 3),
    nightShares: list(Number.isFinite, 2),
  }),
  seed,
  selection,
  season,
  previous: validItems,
  history: list(result, seasons.length),
  phase: (value) => value === 'final',
  plan: fields({
    season,
    owned: validItems,
    days: list(reading, 4),
    hardDay: fields({ sites: object }),
  }),
});
const run = fields({
  key: (v) => typeof v === 'string' && !!v.trim() && v.length <= 128,
  trial,
  game,
});
const route = fields({
  screen: optional((value) => screens.has(value)),
  stage: optional((value) => stages.has(value)),
  riverside: optional(text),
  freePlay: optional(bool),
  fromRiverside: optional(bool),
  number: optional(day),
  depth: optional((v) => integer(v, 0, history.length)),
  listDepth: optional((v) => integer(v, 1, history.length)),
  archiveDepth: optional((v) => integer(v, 1, history.length)),
  attempt: optional((v) => trial(v) && object(v) && summary(v.summary)),
  watched: optional((v) => trial(v) && object(v) && day(v.number)),
  resume: optional(run),
});
function valid(value: unknown): value is Entry {
  return (
    object(value) &&
    route(value) &&
    (value.stage !== 'day' || !!value.number || !!value.watched) &&
    (value.stage !== 'rival' || !!value.resume)
  );
}

// Browser entries survive a deployment and may belong to a different version of the game.
export function gameEntry(): Entry {
  const value: unknown = history.state;
  return valid(value) ? value : empty;
}

export function pushStage(stage: NonNullable<Entry['stage']>, patch: Partial<Entry> = {}) {
  const current = gameEntry();
  history.pushState(
    { ...current, number: undefined, ...patch, stage, depth: (current.depth ?? 0) + 1 },
    '',
  );
}

// history.go(0), including a NaN coerced to zero by the browser, reloads the document.
export function backBy(steps: number) {
  if (!integer(steps, 1, history.length - 1)) {
    return false;
  }
  history.go(-steps);
  return true;
}
