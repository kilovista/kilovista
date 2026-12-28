// SPDX-FileCopyrightText: 2026 Kilovista contributors
// SPDX-License-Identifier: Apache-2.0

import { render, renderHook } from '@testing-library/react';
import { afterEach, expect, it } from 'vitest';
import { i18n } from '../../i18n';
import { useDistrictModels } from './Riverside';
import { SeasonOutcome } from './CampaignOutcome';
import { answer, rules } from './campaign.test-support';
import { begin, initial } from './world-game';

afterEach(async () => {
  await i18n.changeLanguage('en');
});

const cases = [
  [
    'battery-empty',
    'B',
    37,
    'The battery in Estate B was empty from 21:15.',
    'Magazyn na Osiedlu B był pusty od 21:15.',
  ],
  [
    'battery-full',
    'A',
    11,
    'The battery in Estate A was full from 14:45.',
    'Magazyn na Osiedlu A był pełny od 14:45.',
  ],
  [
    'battery-limit',
    'A',
    40,
    'The battery in Estate A was too weak for the peak at 22:00.',
    'Magazyn na Osiedlu A był za słaby na szczyt o 22:00.',
  ],
  [
    'coordination-early',
    'A',
    30,
    'Coordination in Estate A starts at 22:00, but the peak was at 19:30.',
    'Koordynacja na Osiedlu A działa od 22:00, a szczyt był o 19:30.',
  ],
  [
    'coordination-solar',
    'A',
    30,
    'Coordination in Estate A moves cars, not solar power.',
    'Koordynacja na Osiedlu A przesuwa auta, a nie prąd z paneli.',
  ],
  [
    'inverters',
    'A',
    30,
    'Inverters in Estate A limit solar, not demand at 19:30.',
    'Falowniki na Osiedlu A ograniczają panele, nie pobór o 19:30.',
  ],
] as const;

it.each(['en', 'pl'])('replaces only the grid explanation in %s', async (lang) => {
  await i18n.changeLanguage(lang);
  const game = begin(rules, answer(initial(rules)));
  const outcome = () => (
    <SeasonOutcome title={null} game={game} time="22:00">
      {null}
    </SeasonOutcome>
  );
  const { container, rerender } = render(outcome());
  function check(text: string) {
    rerender(outcome());
    const causes = container.querySelectorAll('.outcome-cause');
    expect(causes).toHaveLength(1);
    expect(causes[0]?.textContent?.replaceAll('\u00a0', ' ')).toBe(text);
  }
  const fallback =
    lang === 'en'
      ? 'Transformer A was overloaded most, at 22:00.'
      : 'Najmocniej przeciążony był transformator Osiedla A, o 22:00.';
  check(fallback);
  Reflect.deleteProperty(game.plan, 'reason');
  check(fallback);
  for (const [key, site, step, en, pl] of cases) {
    game.plan.reason = { key, site, step };
    const text = lang === 'en' ? en : pl;
    check(text);
    if (key.startsWith('battery')) {
      game.plan.reason.site = 'SUBSTATION';
      check(
        text
          .replace(/in Estate [AB]/, 'at the substation')
          .replace(/na Osiedlu [AB]/, 'przy stacji zasilającej'),
      );
    }
  }
  game.plan.gridStar = true;
  rerender(outcome());
  expect(container.querySelector('.outcome-cause')).toBeNull();
});

it('updates only the battery display across quarters and keeps full bars off the day view', () => {
  const charge = { B: [0, 1, 49, 50, 99, 100] };
  const { result, rerender } = renderHook(
    (step: number) =>
      useDistrictModels(
        {
          season: 'WINTER',
          equipment: ['BB'],
          added: ['BB'],
          panels: 0.5,
          charge: step < 0 ? undefined : charge,
        },
        step,
        true,
      ),
    { initialProps: 0 },
  );
  const { gear, houses } = result.current;
  for (const [i, count] of [0, 1, 1, 2, 2, 3, 3].entries()) {
    rerender(i === 6 ? -1 : i);
    expect(result.current.gear).toBe(gear);
    expect(result.current.houses).toBe(houses);
    const { lit, glow } = result.current.displays;
    expect(lit.filter((part) => part[6] === 0x38ffbb)).toHaveLength(count);
    expect(lit[0]?.[6]).toBe(count ? 0x00fff7 : 0xb57524);
    expect(glow.length).toBe(count ? 1 : 0);
  }
});

it('uses the substation trace independently of both estates', () => {
  const { result, rerender } = renderHook(
    (step: number) =>
      useDistrictModels(
        {
          season: 'SUMMER',
          equipment: ['BS'],
          added: [],
          panels: 0.5,
          charge: { A: [100, 100], B: [1, 1], SUBSTATION: [0, 50] },
        },
        step,
        true,
      ),
    { initialProps: 0 },
  );
  const bars = () => result.current.displays.lit.filter((part) => part[6] === 0x38ffbb);
  expect(bars()).toHaveLength(0);
  rerender(1);
  expect(bars()).toHaveLength(2);
});
