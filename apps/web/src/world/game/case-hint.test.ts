// SPDX-FileCopyrightText: 2026 Kilovista contributors
// SPDX-License-Identifier: Apache-2.0

import { it, expect } from 'vitest';
import type { CaseChoice } from '../../api/client';
import { checkHints } from './case-hint.test-support';
import { hint } from './case-hint';
import { nextCase, type Entry } from './CaseParts';

// Leading causes from GET /api/v1/cases/{id} in API setting order.
// A dash is a win. Only the pump has adjacent identical overload amounts.
const goals = ['peak', 'ready'].map((key) => ({ key, limit: 8, comparison: '>=' as const }));
const grids = {
  'eight-cars': ['oooooooooo', 'ssssssssss', 'pppppppppp', 'eee-llllll'],
  'before-the-frost': ['ooccc', 'ooocc', 'ooo-c', 'hhhhh'],
  'east-west-roof': ['ggdxx', 'ggdxx', 'gg-xx', 'gg--x'],
  'dearest-quarter-hour': [
    'oobbb',
    'oobbb',
    'oobbb',
    'oo-bb',
    'oo-bb',
    'oor-b',
    'oorrb',
    'oorrr',
    'oorrr',
    'oorrr',
    'oorrr',
    'oorrr',
  ],
  'nurse-on-call': ['ffooo', 'ffooo', 'ff-vv', 'ff-vv', 'ffvvv'],
};
const keys: Record<string, string> = {
  o: 'overload',
  s: 'shared',
  p: 'priority',
  e: 'expensive',
  l: 'late',
  c: 'cold',
  h: 'hot',
  g: 'generation',
  d: 'evening',
  x: 'export',
  b: 'budget',
  r: 'route',
  f: 'shortfall',
  v: 'savings',
};

const ready = [
  [7, 7],
  [6, 3],
  [6, 6],
  [0, 0],
];
function grid(id: string, rows: string[]) {
  return rows.flatMap((row, i) =>
    Array.from(row, (code, j): CaseChoice => {
      const key = keys[code];
      const amount =
        id === 'before-the-frost' && key === 'overload' ? Math.max(i, j) : i * row.length + j;
      const cause = key ? { key, amount, subject: 0, step: 0 } : null;
      return {
        positions: [i, j],
        scores: [
          { earned: true, value: 0, cause: null },
          { earned: code === '-', value: ready[i]?.[j - 8] ?? 7, cause },
        ],
        series: {},
        details: {},
        year: '',
      };
    }),
  );
}
it.each(Object.entries(grids))('can follow every hint in %s', (id, rows) => {
  const choices = grid(id, rows);
  expect(choices).toHaveLength(rows.length * rows[0]!.length);
  checkHints({ id, goals, choices });
});
it('skips equal peaks and drops a remedy without a winning choice', () => {
  const id = 'before-the-frost';
  const choices = grid(id, grids[id]);
  expect(hint({ id, goals, choices }, choices[10]!)).toMatchObject({ position: 2, setting: 1 });
  expect(hint({ id, goals, choices: choices.slice(0, 12) }, choices[10]!)).toBeUndefined();
});
it('skips through all five cases, wraps and ignores the tutorial and solved cases', () => {
  const entries: Entry[] = ['house', 'C', 'frost', 'B', 'bakery', 'nurse'].map((site) => ({
    site,
    stars: -1,
    title: site,
    icon: 'moon',
    open: () => {},
  }));
  let current = entries[1]!;
  const visits = [];
  for (let i = 0; i < 5; i++) {
    current = nextCase(entries, current.site)!;
    visits.push(current.site);
  }
  expect(visits).toEqual(['frost', 'B', 'bakery', 'nurse', 'C']);
  entries[2]!.stars = 3;
  expect(nextCase(entries, 'C')?.site).toBe('B');
  expect(nextCase(entries.slice(0, 3), 'C')).toBeUndefined();
});

it.each([1, 2])('moves midnight starts earlier before changing rule %i', (rule) => {
  const id = 'eight-cars';
  const choices = grid(id, grids[id]);
  const data = { id, goals, choices };
  for (const position of [8, 9]) {
    expect(hint(data, choices[rule * 10 + position]!)).toEqual({
      setting: 1,
      way: -1,
      key: 'earlier',
      position,
    });
  }
  expect(hint(data, choices[rule * 10 + 7]!)).toMatchObject({ setting: 0, key: 'slack' });
});
