// SPDX-FileCopyrightText: 2026 Kilovista contributors
// SPDX-License-Identifier: Apache-2.0

import type { CampaignWeather, FinaleCode, RivalAdvice } from '../../api/client';
import { reason, seasons } from './finale-state';

const indices = Array.from({ length: 1000 }, (_, i) => i);
export function field({ temperatureC, sun }: CampaignWeather) {
  const cold = indices.toSorted((a, b) => temperatureC[a]! - temperatureC[b]!);
  const cells = Array.from({ length: 40 }, (_, i) =>
    cold.slice(i * 25, i * 25 + 25).sort((a, b) => sun[b]! - sun[a]! || a - b),
  ).flat();
  const positions: number[] = [];
  cells.forEach((day, i) => {
    positions[day] = i;
  });
  return { cells, positions };
}

type Area = { label: 'season' | 'pair' | 'frost' | 'cold' | 'bright' | 'dull'; days: number[] };
function areas({ temperatureC, sun }: CampaignWeather) {
  const rows = seasons.map((_, s) => indices.filter((i) => i % 4 === s));
  const mean = (row: number[]) => row.reduce((sum, i) => sum + temperatureC[i]!, 0) / row.length;
  rows.sort((a, b) => mean(a) - mean(b));
  const candidates: Area[] = [];
  for (const [i, row] of rows.entries()) {
    candidates.push({ label: 'season', days: row });
    if (i) {
      candidates.push({ label: 'pair', days: [...rows[i - 1]!, ...row] });
    }
    const cold = row.toSorted((a, b) => temperatureC[a]! - temperatureC[b]!).slice(0, 83);
    candidates.push({
      label: cold.every((d) => temperatureC[d]! < 0) ? 'frost' : 'cold',
      days: cold,
    });
    for (const label of ['bright', 'dull'] as const) {
      const sign = label === 'bright' ? -1 : 1;
      candidates.push({
        label,
        days: row.toSorted((a, b) => sign * (sun[a]! - sun[b]!)).slice(0, 83),
      });
    }
  }
  return candidates;
}
export function cause(code: string) {
  return reason({ code: code as FinaleCode, count: 1 });
}
export function explain(days: string, weather: CampaignWeather) {
  const lost = indices.filter((i) => days[i] !== '.');
  if (!lost.length) {
    return;
  }
  const ranked = areas(weather)
    .map((area) => {
      const misses = area.days.filter((i) => days[i] !== '.');
      return { ...area, misses, f1: (2 * misses.length) / (lost.length + area.days.length) };
    })
    .sort((a, b) => b.f1 - a.f1);
  let best = ranked.find((a) => 2 * a.misses.length >= lost.length) ?? ranked[0]!;
  let matches = largest(days, best.misses);
  let overall: number | undefined;
  let style = form(best, lost.length, matches.length);
  if (style === 'place') {
    const group = largest(days, lost);
    const code = days[group[0]!]!;
    const regions = ranked
      .map((a) => ({ area: a, hits: a.misses.filter((i) => days[i] === code) }))
      .sort(
        (a, b) =>
          b.hits.length / (group.length + b.area.days.length) -
          a.hits.length / (group.length + a.area.days.length),
      );
    const fit = regions.find((r) => 2 * r.hits.length >= lost.length) ?? regions[0]!;
    best = fit.area;
    matches = fit.hits;
    if (group.length * 2 >= lost.length && lost.length !== 2) {
      // The leading cause can span more than two seasons. Count it without a weather qualifier.
      if (matches.length * 2 < lost.length) {
        overall = group.length;
      }
      style = 'count';
    }
  }
  const { positions } = field(weather);
  const day = matches.toSorted((a, b) => (positions[b]! % 25) - (positions[a]! % 25))[0]!;
  return {
    ...best,
    overall,
    style,
    day,
    ...cause(days[day]!),
    matches: matches.length,
    lost: lost.length,
  };
}
function largest(days: string, sample: number[]) {
  const groups: Record<string, number[]> = {};
  for (const i of sample) {
    (groups[days[i]!] ??= []).push(i);
  }
  return Object.values(groups).sort((a, b) => b!.length - a!.length)[0]!;
}
function form(
  a: { days: number[]; misses: number[] },
  lost: number,
  n: number,
): 'count' | 'overload' | 'place' {
  if (2 * a.misses.length < lost || (lost === 2 && n === 1)) {
    return 'place';
  }
  if (2 * a.misses.length >= a.days.length) {
    return 'overload';
  }
  return n * 2 >= lost ? 'count' : 'place';
}
export function adviceKind(a: RivalAdvice) {
  return a.change ? 'change' : a.best > 5 ? 'challenge' : 'best';
}
