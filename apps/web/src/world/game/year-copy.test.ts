// SPDX-FileCopyrightText: 2026 Kilovista contributors
// SPDX-License-Identifier: Apache-2.0

import { renderHook } from '@testing-library/react';
import { it, expect } from 'vitest';
import { i18n } from '../../i18n';
import { useLabels } from './WorldGame';
import { badDays, comparisonText, adviceText, describe, itemLabel } from './year-copy';
import type { explain } from './year-field';
type Area = NonNullable<ReturnType<typeof explain>>;
const area: Area = {
  overall: undefined,
  style: 'overload',
  label: 'frost',
  days: [1],
  kind: 'night',
  site: 'B',
  matches: 13,
  lost: 14,
  misses: [1],
  day: 1,
  f1: 0.5,
};
const pair = Array<number>(250).fill(1).concat(0);
const forms: [Partial<Area>, string, string][] = [
  [
    { style: 'count', label: 'cold', site: 'SUBSTATION', matches: 2, lost: 2 },
    'Both lost days are cold nights at the substation.',
    'Oba złe dni to chłodne noce w stacji.',
  ],
  [
    { style: 'count', overall: 104, lost: 167, site: 'A' },
    '104 of your 167 lost days are nights at Estate A.',
    '104 ze 167 złych dni to noce na Osiedlu A.',
  ],
  [
    { style: 'count', kind: 'evening', site: 'SUBSTATION', matches: 10, lost: 10 },
    'All 10 lost days are frosty evenings at the substation.',
    'Wszystkie złe dni (10) to mroźne wieczory w stacji.',
  ],
  [
    { style: 'count', matches: 1, lost: 2 },
    'Estate B overloads at night.',
    'Osiedle B przeciąża się nocą.',
  ],
  [
    { style: 'count', label: 'dull' },
    '13 of your 14 lost days are cloudy nights at Estate B.',
    '13 z 14 złych dni to pochmurne noce na Osiedlu B.',
  ],
  [{}, 'Frosty nights overload Estate B.', 'Mroźne noce przeciążają Osiedle B.'],
  [{ label: 'season' }, 'Winter overloads Estate B.', 'Zima przeciąża Osiedle B.'],
  [
    { label: 'pair', site: 'SUBSTATION', days: pair },
    'Winter and autumn overload the substation.',
    'Zima i jesień przeciążają stację.',
  ],
  [
    { kind: 'solar', label: 'bright' },
    'Sunny noons overload Estate B.',
    'Słoneczne południa przeciążają Osiedle B.',
  ],
  [
    { style: 'place', site: 'SUBSTATION' },
    'The substation overloads at night.',
    'Stacja przeciąża się nocą.',
  ],
  [
    { style: 'count', lost: 1 },
    'One lost day: a night at Estate B.',
    'Jedyny zły dzień: noc na Osiedlu B.',
  ],
  [
    { style: 'count', kind: 'evening', site: 'SUBSTATION' },
    '13 of your 14 lost days are frosty evenings at the substation.',
    '13 z 14 złych dni to mroźne wieczory w stacji.',
  ],
  [
    { style: 'count', label: 'pair', days: Array<number>(250).fill(2).concat(3) },
    '13 of your 14 lost days: spring and summer nights, Estate B.',
    '13 z 14 złych dni: noce wiosną i latem, Osiedle B.',
  ],
];
for (const language of ['en', 'pl'] as const) {
  it('uses case and time forms in ' + language, async () => {
    await i18n.changeLanguage(language);
    const labels = renderHook(useLabels).result.current;
    for (const [patch, en, pl] of forms) {
      expect(describe(labels, { ...area, ...patch })).toBe(language === 'pl' ? pl : en);
    }
  });
  it('describes changes in ' + language, async () => {
    await i18n.changeLanguage(language);
    const labels = renderHook(useLabels).result.current;
    const changes = [
      { item: 'WB', enabled: true, when: 'FINALE' },
      { item: 'IA', enabled: false, when: 'FINALE' },
    ];
    const swap = adviceText(labels, {
      version: '1',
      best: 80,
      change: { gain: 80, changes, days: [] },
    });
    expect(swap).toBe(
      language === 'pl'
        ? 'Ocieplenie B zamiast falowników A: +80 dni.'
        : 'Insulation B instead of inverters A: 80 more safe days.',
    );
    const options: [string, boolean, number, string, string][] = [
      [
        'TS',
        false,
        12,
        'Without the bigger substation: 12 more safe days.',
        'Bez większej stacji: +12 dni.',
      ],
      [
        'BS',
        false,
        12,
        'Without the community battery: 12 more safe days.',
        'Bez magazynu energii: +12 dni.',
      ],
      ['CA', true, 740, 'Coordination A: 740 more safe days.', 'Koordynacja A: +740 dni.'],
      ['IB', false, 12, 'Without inverters B: 12 more safe days.', 'Bez falowników B: +12 dni.'],
      [
        'night',
        false,
        12,
        'Night charging at 50%: 12 more safe days.',
        'Nocne ładowanie na 50%: +12 dni.',
      ],
      ['spread', true, 1, 'Staggered charging: 1 more safe day.', 'Rozłożone ładowanie: +1 dzień.'],
    ];
    for (const [item, enabled, gain, en, pl] of options) {
      expect(
        adviceText(labels, {
          version: '1',
          best: gain,
          change: { gain, days: [], changes: [{ item, enabled, when: 'FINALE' }] },
        }),
      ).toBe(language === 'pl' ? pl : en);
    }
    expect(itemLabel(labels, 'BS')).toBe(
      language === 'pl' ? labels.t('game.B') : 'The community battery',
    );
    expect(itemLabel(labels, 'night', false)).toContain('50%');
  });
  it('compares in ' + language, async () => {
    await i18n.changeLanguage(language);
    const labels = renderHook(useLabels).result.current;
    const result = {
      better: { name: language === 'pl' ? 'Rok 3' : 'Year 3' },
      gap: 99,
    } as Parameters<typeof comparisonText>[1];
    expect(comparisonText(labels, result, false).title).toBe(
      language === 'pl'
        ? 'Rok 3 ma o 99 bezpiecznych dni więcej.'
        : 'Year 3 keeps 99 more days safe.',
    );
    expect(comparisonText(labels, { ...result, gap: 22 }, false).title).toBe(
      language === 'pl'
        ? 'Rok 3 ma o 22 bezpieczne dni więcej.'
        : 'Year 3 keeps 22 more days safe.',
    );
    const credit = { item: 'IA', days: Array<number>(64).fill(1), season: 'WINTER' as const };
    const single = { ...result, credit: { ...credit, days: [1] } };
    expect(comparisonText(labels, single, true).credit).toBe(
      language === 'pl' ? 'Falowniki A ratują 1 zimową noc.' : 'Inverters A save 1 winter night.',
    );
    expect(comparisonText(labels, single, false).credit).toBe(
      language === 'pl' ? 'Falowniki A ratują 1 zimowy dzień.' : 'Inverters A save 1 winter day.',
    );
    expect(comparisonText(labels, { ...result, credit }, true).credit).toBe(
      language === 'pl'
        ? 'Falowniki A ratują 64 zimowe noce.'
        : 'Inverters A save 64 winter nights.',
    );
  });
}

it.each([99, 100, 199, 200])('uses the Polish preposition for %i bad days', (total) => {
  const t = i18n.getFixedT('pl', 'world');
  const prep = total === 100 || total === 199 ? 'ze' : 'z';
  expect(badDays(t, total, total, 'pl').replaceAll(' ', ' ')).toBe(
    total + ' ' + prep + ' ' + total + ' złych dni',
  );
});
