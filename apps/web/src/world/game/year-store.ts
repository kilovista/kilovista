// SPDX-FileCopyrightText: 2026 Kilovista contributors
// SPDX-License-Identifier: Apache-2.0

import type { CampaignRules, RivalRequest } from '../../api/client';
import { validYearPlans } from './campaign-input';
import { equipment, rivalPlan, type Trial } from './finale-state';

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
    validYearPlans(y)
  );
}
function archive(): Year[] | undefined {
  try {
    const data: unknown = JSON.parse(localStorage.getItem(key) ?? '[]');
    return Array.isArray(data) ? data : undefined;
  } catch {
    return undefined;
  }
}
function current(data: Year[]) {
  return data.filter(valid).sort((a, b) => b.date.localeCompare(a.date));
}
export function years() {
  return current(archive() ?? []);
}

// Use one read for every edit. Unknown versions and invalid siblings stay opaque.
function update(edit: (rows: Year[]) => Year[] | boolean) {
  const data = archive();
  if (!data) {
    return false;
  }
  const rows = edit(current(data));
  if (typeof rows === 'boolean') {
    return rows;
  }
  try {
    localStorage.setItem(key, JSON.stringify([...rows, ...data.filter((row) => !valid(row))]));
    return true;
  } catch {
    return false;
  }
}
export function renameYear(year: Year, value: string) {
  const name = value.trim() || year.name;
  if (name === year.name) {
    return true;
  }
  return update((rows) => {
    const original = rows.find((row) => identity(row) === identity(year));
    return (
      !!original &&
      name.length <= 24 &&
      rows.map((row) => (row === original ? { ...row, name } : row))
    );
  });
}
export function removeYear(year: Year) {
  return update((rows) => rows.filter((row) => identity(row) !== identity(year)));
}
export function identity(y: Year) {
  return [
    y.version,
    y.seed,
    ...y.seasons.map((p) => [p.night, p.timers, ...p.items.toSorted()].join('-')),
  ].join('/');
}
export function saveYear(s: Trial, name: ((n: number) => string) | string) {
  if (!s.summary) {
    return false;
  }
  const { safe, days, stars } = s.summary;
  return update((rows) => {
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
    return !!valid(row) && [row, ...rows.filter((y) => y !== old)];
  });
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
