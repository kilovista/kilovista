// SPDX-FileCopyrightText: 2026 Kilovista contributors
// SPDX-License-Identifier: Apache-2.0

import type { CampaignRules, RivalPlan, RivalRequest } from '../../api/client';
import { equipment, rivalPlan, order, type Trial } from './finale-state';

export type Year = RivalRequest & {
  name: string;
  date: string;
  version: string;
  stars: number;
  safe: number;
  days: string;
};
const version: CampaignRules['version'] = '1';
const key = 'kilovista.years';
function integer(n: number, max: number) {
  return Number.isInteger(n) && n >= 0 && n <= max;
}
function retains(p: RivalPlan, previous?: RivalPlan) {
  return !previous || previous.items.every((k) => p.items.includes(k));
}
function validPlan(p: RivalPlan, i: number, all: RivalPlan[]) {
  return (
    p &&
    ['half', 'full'].includes(p.night) &&
    ['sync', 'spread'].includes(p.timers) &&
    validItems(p, i) &&
    retains(p, all[i - 1]) &&
    !(p.items.includes('CA') && p.items.includes('CB') && p.timers === 'spread')
  );
}
function metadata(y: Year) {
  return (
    y &&
    validLabel(y) &&
    y.version === version &&
    integer(y.seed, 2147483647) &&
    y.seed > 0 &&
    integer(y.stars, 15)
  );
}
function valid(y: Year) {
  return (
    metadata(y) &&
    typeof y.days === 'string' &&
    /^[.A-Q]{1000}$/.test(y.days) &&
    y.safe === y.days.split('.').length - 1 &&
    Array.isArray(y.seasons) &&
    y.seasons.length === 4 &&
    [...y.seasons, y.finale].every(validPlan)
  );
}
export function years() {
  try {
    const data: Year[] = JSON.parse(localStorage.getItem(key) ?? '[]');
    if (Array.isArray(data)) {
      return data.filter(valid).sort((a, b) => b.date.localeCompare(a.date));
    }
  } catch {
    /* Storage can be unavailable. */
  }
  return [];
}
export function writeYears(rows: Year[]) {
  try {
    localStorage.setItem(key, JSON.stringify(rows));
    return true;
  } catch {
    return false;
  }
}
export function identity(y: Year) {
  return [
    y.seed,
    ...y.seasons.map((p) => [p.night, p.timers, ...p.items.toSorted()].join('-')),
  ].join('/');
}
export function saveYear(s: Trial, name: ((n: number) => string) | string) {
  const rows = years();
  const { safe, days, stars } = s.summary!;
  const row = {
    seed: s.seed,
    seasons: s.seasons,
    version: s.version,
    stars: s.stars + stars,
    safe,
    days,
    finale: rivalPlan(equipment(s), s.full, s.spread),
    name: freeName(rows, name),
    date: new Date().toISOString(),
  };
  const old = rows.find((y) => identity(y) === identity(row));
  if (old) {
    if (old.safe >= safe) {
      return true;
    }
    row.name = old.name;
  }
  return !!valid(row) && writeYears([row, ...rows.filter((y) => y !== old)]);
}

function freeName(rows: Year[], name: ((n: number) => string) | string) {
  const used = new Set(rows.map((y) => y.name));
  for (let i = 0; i <= rows.length; i++) {
    const suffix = i ? ' ' + (i + 1) : '';
    const candidate =
      typeof name === 'string'
        ? name.slice(0, 24 - suffix.length) + suffix
        : name(rows.length + 1 + i).slice(0, 24);
    if (!used.has(candidate)) {
      return candidate;
    }
  }
  return '';
}
function validItems(p: RivalPlan, i: number) {
  return (
    Array.isArray(p.items) &&
    p.items.every((k) => order.slice(0, i === 4 ? 12 : 9).some((v) => v === k)) &&
    new Set(p.items).size === p.items.length
  );
}
function validLabel(y: Year) {
  return (
    typeof y.name === 'string' &&
    y.name.trim() &&
    y.name.length <= 24 &&
    typeof y.date === 'string' &&
    Number.isFinite(Date.parse(y.date)) &&
    new Date(y.date).toISOString() === y.date
  );
}
