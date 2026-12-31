// SPDX-FileCopyrightText: 2026 Kilovista contributors
// SPDX-License-Identifier: Apache-2.0

import type { CampaignWeather } from '../../api/client';
import { afterEach, expect, test, vi } from 'vitest';
import { game, finishedYear } from './finished-year.test-support';
import { order, rivalPlan, startTrial, type Trial } from './finale-state';
import { decode, encode } from './year-code';
import { adviceKind, field, explain } from './year-field';
import {
  changedDays,
  challengeTrial,
  compare,
  difference,
  replayYear,
  api,
  type Source,
} from './year-replay';
import { years, saveYear, renameYear, removeYear, type Year } from './year-store';
import { writeYears } from './year-store.test-support';

afterEach(() => {
  localStorage.clear();
  vi.restoreAllMocks();
});
const name = (n: number) => 'Year ' + n;
function trial(safe: number): Trial {
  return {
    ...startTrial(finishedYear(2)),
    summary: {
      safe,
      days: '.'.repeat(safe) + 'A'.repeat(1000 - safe),
      stars: 1,
      causes: [],
      forecast: [],
      owned: [],
      full: false,
      spread: false,
    },
  };
}
test('only an improvement replaces the plan, retaining the name', () => {
  expect(saveYear(trial(850), name)).toBe(true);
  saveYear({ ...trial(870), added: ['WA'] }, name);
  saveYear({ ...trial(860), added: ['WB'] }, name);
  saveYear({ ...trial(870), added: ['WB'] }, name);
  expect(years()).toHaveLength(1);
  expect(years()[0]).toMatchObject({ name: 'Year 1', safe: 870 });
  expect(years()[0]!.finale.items).toContain('WA');
  saveYear({ ...trial(860), seed: 123 }, name);
  expect(years()).toHaveLength(2);
});
test.each(['{', 'null', '{}'])('keeps an unreadable archive intact (%s)', (stored) => {
  localStorage.setItem('kilovista.years', stored);
  expect(years()).toEqual([]);
  expect(saveYear(trial(811), name)).toBe(false);
  expect(localStorage.getItem('kilovista.years')).toBe(stored);
});
test('editing this rules version preserves other versions, including a matching seed', () => {
  saveYear(trial(811), name);
  const y = years()[0]!;
  const hidden = [{ ...y, version: '2', extra: { unknown: true } }, null, { version: '0' }];
  writeYears([y, ...hidden]);
  expect(saveYear(trial(812), name)).toBe(true);
  expect(years()).toHaveLength(1);
  expect(renameYear(y, 'New name')).toBe(true);
  expect(years()[0]).toMatchObject({ name: 'New name', safe: 812 });
  expect(removeYear(y)).toBe(true);
  expect(years()).toEqual([]);
  expect(JSON.parse(localStorage.getItem('kilovista.years')!)).toEqual(hidden);
});
test('a failed read cannot turn an edit into an empty library', () => {
  saveYear(trial(840), name);
  const original = years();
  vi.spyOn(Storage.prototype, 'getItem').mockImplementationOnce(() => {
    throw Error();
  });
  expect(saveYear({ ...trial(890), seed: 123 }, name)).toBe(false);
  expect(years()).toEqual(original);
});
test('invalid siblings leave valid years intact', () => {
  saveYear(trial(811), name);
  const y = years()[0]!;
  const bad = [
    { name: '' },
    { date: '?' },
    { safe: 4 },
    { stars: 16 },
    { days: 'X'.repeat(1000) },
    { version: '2' },
    { seasons: [null, null, null, null] },
    { finale: { ...y.finale, items: ['XX'] } },
    { seed: 0 },
  ];
  writeYears([...bad.map((p) => ({ ...y, ...p }) as Year), y]);
  expect(years()).toEqual([y]);
  vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
    throw Error();
  });
  expect(saveYear(trial(855), name)).toBe(false);
});
test('Crockford codes round trip all purchase stages and detect every symbol substitution', () => {
  const plans = Array.from({ length: 5 }, (_, i) =>
    rivalPlan(order.slice(0, i === 4 ? 12 : i * 2), i % 2 === 0, false),
  );
  const record = { seed: 2147483647, version: '1', seasons: plans.slice(0, 4), finale: plans[4]! };
  const code = encode(record);
  expect(decode(code)).toEqual(record);
  for (let i = 0; i < code.length; i++) {
    if (code[i] === '-') {
      continue;
    }
    for (const c of '0123456789ABCDEFGHJKMNPQRSTVWXYZ') {
      if (code[i] === c) {
        continue;
      }
      {
        expect(decode(code.slice(0, i) + c + code.slice(i + 1))).toBeUndefined();
      }
    }
  }
  expect(
    decode(encode({ ...record, finale: { ...record.finale, timers: 'spread' } }))?.finale.timers,
  ).toBe('sync');
});
test('an unaffordable first season fails before evaluating the finale', async () => {
  const p = rivalPlan(['TA', 'TB'], false, false);
  const request = decode(encode({ seed: 7, version: '1', seasons: [p, p, p, p], finale: p }))!;
  const read = vi.fn<Source['read']>().mockResolvedValue(game.plan);
  await expect(
    replayYear({ rules: game.rules, read, cached: () => undefined }, request),
  ).resolves.toBeUndefined();
  expect(read).toHaveBeenCalledTimes(1);
});
const weather: CampaignWeather = {
  version: '1',
  temperatureC: Array.from({ length: 1000 }, (_, i) => (i % 20) - 5),
  sun: Array.from({ length: 1000 }, (_, i) => i % 7),
};
test('temperature columns are a complete permutation with brightest days first', () => {
  const { cells, positions } = field(weather);
  expect(new Set(cells).size).toBe(1000);
  const sorted = Array.from(cells.keys()).sort(
    (a, b) => weather.temperatureC[a]! - weather.temperatureC[b]!,
  );
  for (let i = 0; i < 1000; i += 25) {
    const row = cells.slice(i, i + 25);
    expect(row.toSorted((a, b) => a - b)).toEqual(sorted.slice(i, i + 25).sort((a, b) => a - b));
    const sun = row.map((d) => weather.sun[d]!);
    expect(sun).toEqual(sun.toSorted((a, b) => b - a));
  }
  expect(cells.every((d, i) => positions[d] === i)).toBe(true);
});
test('every reported loss and its cause are supported by the selected days', () => {
  let state = 42;
  const random = () => (state = (state * 16807) % 2147483647) / 2147483647;
  expect(explain('.'.repeat(1000), weather)).toBeUndefined();
  for (let n = 1; n <= 300; n++) {
    const days = Array.from({ length: 1000 }, () =>
      random() > n / 300 ? '.' : 'ACFHQ'[Math.floor(random() * 5)],
    ).join('');
    const a = explain(days, weather);
    expect(!a).toBe(days === '.'.repeat(1000));
    if (!a) {
      continue;
    }
    expect(a.misses).toEqual(a.days.filter((i) => days[i] !== '.'));
    expect(a.misses).toContain(a.day);
    expect(a.lost).toBe(days.replaceAll('.', '').length);
    expect(a.matches).toBe(a.misses.filter((i) => days[i] === days[a.day]).length);
    verifyCount(a, days);
    expect(a.label !== 'frost' || a.days.every((i) => weather.temperatureC[i]! < 0)).toBe(true);
  }
});
test('answer thresholds', () => {
  expect(adviceKind({ version: '1', best: 5, change: null })).toBe('best');
  expect(adviceKind({ version: '1', best: 6, change: null })).toBe('challenge');
  expect(adviceKind({ version: '1', best: 6, change: { gain: 6, days: [], changes: [] } })).toBe(
    'change',
  );
});
test('credit requires replay evidence and a gap above five', async () => {
  saveYear(trial(1000), name);
  const y = years()[0]!;
  const newer = { ...y, finale: rivalPlan(['BB'], false, false) };
  const older = { ...y, finale: rivalPlan([], false, false), days: '.F..'.repeat(250), safe: 750 };
  expect(difference(y, { ...older, safe: 995 }).tie).toBe(true);
  const client = api();
  const read = vi
    .spyOn(client, 'getCampaignFinale')
    .mockResolvedValue({ ...trial(750).summary!, days: older.days });
  expect((await compare(newer, older, client)).credit).toMatchObject({
    item: 'BB',
    season: 'WINTER',
  });
  read
    .mockResolvedValueOnce({ ...trial(750).summary!, days: older.days })
    .mockResolvedValueOnce(trial(1000).summary!);
  expect((await compare(newer, older, client)).credit).toBeUndefined();
});

test('credits the largest replayed season despite a stray saved day', async () => {
  saveYear(trial(1000), name);
  const y = years()[0]!;
  const newer = { ...y, finale: rivalPlan(['BB', 'WA'], false, false) };
  const older = { ...y, finale: rivalPlan([], false, false) };
  const missed = (n: number) => '.F..'.repeat(n) + 'A' + '.'.repeat(999 - 4 * n);
  const client = api();
  const read = vi.spyOn(client, 'getCampaignFinale');
  for (const n of [12, 6, 9, 12, 5, 5]) {
    read.mockResolvedValueOnce({ ...trial(999 - n).summary!, days: missed(n) });
  }
  const { credit } = await compare(newer, older, client);
  expect(credit).toEqual({
    item: 'WA',
    season: 'WINTER',
    days: Array.from({ length: 9 }, (_, i) => 1 + 4 * i),
  });
  expect((await compare(newer, older, client)).credit).toBeUndefined();
});
test('ranks eligible regions first and never gives a count for a minority cause', () => {
  const days = Array.from({ length: 1000 }, (_, i) =>
    i % 4 === 0 && i < 80 ? 'A' : i % 4 === 1 && i < 64 ? 'B' : i % 4 === 2 && i < 60 ? 'D' : '.',
  ).join('');
  const explanation = explain(days, weather)!;
  expect(days[explanation.day]).toBe('A');
  expect(explanation.style).toBe('place');
});
test('finds free local and code names after deletion and retains them on improvement', () => {
  saveYear(trial(800), name);
  const y = years()[0]!;
  writeYears([{ ...y, name: 'Year 2' }]);
  saveYear({ ...trial(820), seed: 99 }, name);
  saveYear({ ...trial(820), seed: 98 }, 'Year by code');
  saveYear({ ...trial(825), seed: 97 }, 'Year by code');
  saveYear({ ...trial(890), seed: 97 }, name);
  expect(
    years()
      .map((r) => r.name)
      .sort((a, b) => a.localeCompare(b)),
  ).toEqual(['Year 2', 'Year 3', 'Year by code', 'Year by code 2']);
});
test('accepts lower case, separator variants and ambiguous Crockford letters', () => {
  const p = rivalPlan([], false, false);
  const record = { seed: 1, version: '1', seasons: [p, p, p, p], finale: p };
  const code = encode(record).toLowerCase().replaceAll('-', ' - ').replaceAll('0', 'o');
  expect(decode(code.replaceAll('1', 'i'))).toEqual(record);
  expect(decode(code.replaceAll('1', 'l'))).toEqual(record);
});
test('a challenge restores the best score and upgrade deltas', async () => {
  vi.stubGlobal('fetch', () => Promise.resolve(Response.json({ safe: 840 })));
  try {
    const restored = await challengeTrial({ ...trial(880), added: ['WA'] });
    expect(restored.best).toBe(880);
    expect(restored.effects).toEqual([{ code: 'WA', delta: 40 }]);
  } finally {
    vi.unstubAllGlobals();
  }
});

test('reads the changed plan only if some previously safe days are lost', async () => {
  saveYear(trial(750), name);
  const y = { ...years()[0]!, finale: rivalPlan(['CA'], false, true) };
  const client = api();
  const read = vi.spyOn(client, 'getCampaignFinale').mockResolvedValue(trial(752).summary!);
  const change = {
    changes: [{ item: 'CB', enabled: true, when: 'FINALE' }],
    days: [1, 2, 3],
    gain: 3,
  };
  expect(await changedDays(y, change, client)).toBeUndefined();
  expect(read).not.toHaveBeenCalled();
  expect(await changedDays(y, { ...change, gain: 2 }, client)).toBe(trial(752).summary!.days);
  expect(read).toHaveBeenCalledWith('half-sync-CA-CB', y.seed);
});

test('the watched day follows the leading cause across the year', () => {
  const days = Array.from({ length: 1000 }, (_, i) =>
    i % 4 === 3 && i < 244 ? 'A' : i % 4 < 2 && i < 208 ? 'B' : '.',
  ).join('');
  const a = explain(days, {
    ...weather,
    temperatureC: weather.temperatureC.map((_, i) => [4, -5, 9, 22][i % 4]!),
  })!;
  expect(a.kind).toBe('night');
  expect(days[a.day]).toBe('B');
  expect(a.style).toBe('count');
  expect(a.overall ?? a.matches).toBe(104);
});

function verifyCount(a: NonNullable<ReturnType<typeof explain>>, days: string) {
  expect(!a.overall || a.overall === days.split(days[a.day]!).length - 1).toBe(true);
  expect(a.style !== 'count' || (a.overall ?? a.matches) * 2 >= a.lost).toBe(true);
  expect(a.style === 'place').toBe(
    !a.overall &&
      (2 * a.misses.length < a.lost ||
        (a.misses.length * 2 < a.days.length && 2 * a.matches < a.lost)),
  );
}
