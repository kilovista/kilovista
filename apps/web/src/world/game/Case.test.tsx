// SPDX-FileCopyrightText: 2026 Kilovista contributors
// SPDX-License-Identifier: Apache-2.0

import { act, fireEvent, render, renderHook, screen } from '@testing-library/react';
import axe from 'axe-core';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { i18n } from '../../i18n';
import en from '../../i18n/locales/en/world.json';
import pl from '../../i18n/locales/pl/world.json';
import { WorldEstate } from '../WorldEstate';
import type { CaseChoice, CaseReplay, CaseCause } from '../../api/client';
import Case from './Case';
import { useBest } from './use-best';
import { cases } from './cases';
import { carsAt } from './case-cars';
import { clock } from '../../ui/format';
import { advance, isOverload } from './use-case';
import { cable, parking, surroundings } from './forecourt';
import { hatchback } from './car';
import { anchor } from './case-camera';
import { rowBounds } from './car-bounds.test-support';

// BlockCase samples for the tested plans. Only the arrival test needs a live power frame.
function sample(
  rule: number,
  start: number,
  price: number,
  cause: CaseCause | null,
  ready = 7,
): CaseChoice {
  const series: CaseChoice['series'] = { loadW: [] };
  for (let car = 1; car <= 8; car++) {
    series[`car${car}W`] = [];
    series[`car${car}Wh`] = [];
  }
  return {
    positions: [rule, start],
    year: '',
    details: {},
    series,
    scores: [
      cause?.key === 'overload' ? 160008 : 124000,
      cause && cause.key !== 'expensive' ? ready : 8,
      price,
    ].map((value, i) => {
      const failed =
        cause && i === (cause.key === 'overload' ? 0 : cause.key === 'expensive' ? 2 : 1);
      return { value, earned: !failed, cause: failed ? cause : null };
    }),
  };
}
const defaultChoice = sample(2, 4, 0.6, { key: 'priority', step: 70, amount: 15480, subject: 6 });
for (const [i, w] of [7200, 7200, 7200, 3527].entries()) {
  defaultChoice.series[`car${i + 1}W`]![28] = w;
}
const data: CaseReplay = {
  id: 'eight-cars',
  stepMinutes: 15,
  startStep: 16,
  endStep: 72,
  settings: [
    { key: 'rule', values: ['FULL', 'EQUAL', 'EARLIEST', 'LEAST_SLACK'] },
    { key: 'startStep', values: [32, 34, 36, 38, 40, 42, 44, 46, 48, 50] },
  ],
  goals: [
    { key: 'peakW', limit: 124000, comparison: '<=' },
    { key: 'ready', limit: 8, comparison: '>=' },
    { key: 'pricePerKwh', limit: 0.75, comparison: '<=' },
  ],
  facts: {
    car: [1, 2, 3, 4, 5, 6, 7, 8],
    arrival: [38, 38, 38, 18, 29, 19, 19, 17],
    departure: [68, 68, 68, 69, 69, 70, 72, 72],
    needWh: [14000, 14000, 14000, 20000, 14000, 49500, 8000, 16000],
  },
  choices: [
    defaultChoice,
    sample(0, 4, 0.6, { key: 'overload', step: 40, amount: 36008, subject: 0 }),
    sample(1, 4, 0.6, { key: 'shared', step: 70, amount: 17152, subject: 6 }),
    sample(1, 3, 0.682, { key: 'shared', step: 70, amount: 14618, subject: 6 }),
    sample(3, 4, 0.6, { key: 'late', step: 70, amount: 900, subject: 6 }),
    sample(3, 2, 0.764, { key: 'expensive', step: 69, amount: 0.014, subject: 4 }),
    sample(3, 3, 0.697, null),
    sample(3, 8, 0.6, { key: 'late', step: 70, amount: 13900, subject: 6 }, 0),
  ],
};
beforeEach(() => {
  vi.stubGlobal(
    'fetch',
    vi.fn<typeof fetch>().mockImplementation(async () => Response.json(data)),
  );
  localStorage.setItem('kilovista.welcome', 'shown');
  vi.stubGlobal('matchMedia', () => ({
    matches: true,
    addEventListener: vi.fn<() => void>(),
    removeEventListener: vi.fn<() => void>(),
  }));
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null);
});
afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  vi.useRealTimers();
  history.replaceState(null, '', '/');
  localStorage.clear();
});
it('loads, offers retry after failure and opens the returned plans', async () => {
  vi.mocked(fetch).mockResolvedValueOnce(new Response(null, { status: 503 }));
  const leave = vi.fn<() => void>();
  render(
    <Case
      next={{ title: 'Next', icon: 'chevronRight', open: () => {} }}
      item={cases[0]}
      record={() => {}}
      leave={leave}
    />,
  );
  expect(screen.getByRole('button', { name: en.game.loading })).toBeDisabled();
  fireEvent.click(await screen.findByText(en.game.retry));
  await screen.findByText(en.cases.who);
  fireEvent.click(screen.getByRole('link', { name: /Kilovista/ }));
  expect(leave).toHaveBeenCalledOnce();
  expect(fetch).toHaveBeenCalledWith(location.origin + '/api/v1/cases/eight-cars', {
    method: 'GET',
    signal: expect.any(AbortSignal),
  });
});
it('keeps the previous plan and ignores stale frames', () => {
  const plan = advance({ positions: [2, 4], phase: 'plan', frame: 0 }, { positions: [3, 3] }, 56);
  const playing = advance(plan, 'play', 56);
  const result = advance(playing, 56, 56);
  expect(advance(playing, 'skip', 56)).toEqual(result);
  expect(advance(result, 12, 56)).toBe(result);
  expect(advance(result, 'again', 56)).toEqual(plan);
  expect(clock(50)).toBe('00:30');
});
it('replays boundaries, arrivals and departures', () => {
  const at = (step: number) => carsAt(data, defaultChoice, step - 16, true);
  expect(at(16).some((c) => c.present)).toBe(false);
  expect(
    at(44)
      .filter((c) => c.charging)
      .map((c) => c.id),
  ).toEqual([1, 2, 3, 4]);
  expect(
    at(44)
      .filter((c) => c.waiting)
      .map((c) => c.id),
  ).toEqual([5, 6, 7, 8]);
  expect(
    at(68)
      .filter((c) => c.present)
      .map((c) => c.id),
  ).toEqual([4, 5, 6, 7, 8]);
  expect(
    at(70)
      .filter((c) => c.present)
      .map((c) => c.id),
  ).toEqual([7, 8]);
  expect(at(72).some((c) => c.present)).toBe(false);
});
it('fits two rows between tags and keeps instanced meshes within budget', () => {
  const lot = parking(carsAt(data, defaultChoice, 28, true));
  const { m } = surroundings(44);
  const fleet = Object.values(hatchback());
  const carTriangles = fleet.reduce(
    (total, part) => total + (part.index?.count ?? part.getAttribute('position').count) / 3,
    0,
  );
  const triangles = [m, lot].reduce(
    (total, parts) =>
      total +
      80 * parts.trees.length +
      // One bevel segment makes each forecourt box a 3 × 3 grid on six faces.
      12 * (parts.lit.length + parts.solid.length * (parts === lot ? 9 : 1)) +
      2 * (parts.shade.length + parts.pools.length + parts.glow.length),
    8 * carTriangles + 2 * cable[0]!.points.length,
  );
  const calls =
    fleet.length +
    1 +
    [m, lot].flatMap((parts) => Object.values(parts)).filter((batch) => batch.length).length +
    1;
  expect(calls).toBeLessThanOrEqual(60);
  expect(triangles).toBeLessThanOrEqual(1400000);
  expect(carTriangles).toBeLessThanOrEqual(6000);
  for (const [i, row] of rowBounds.entries()) {
    expect(row.bottom).toBeLessThan(parseFloat(anchor(i * 4, 0, 30).top));
  }
  expect(rowBounds[1]!.top).toBeGreaterThan(parseFloat(anchor(0, 0, 30).top) + 6.9);
});
it('retains the highest score after remount and handles disabled storage', () => {
  const first = renderHook(() => useBest('eight-cars'));
  act(() => first.result.current.record(3));
  act(() => first.result.current.record(2));
  expect(renderHook(() => useBest('eight-cars')).result.current.best).toBe(3);
  vi.stubGlobal('localStorage', undefined);
  const second = renderHook(() => useBest('house'));
  act(() => second.result.current.record(2));
  expect(second.result.current.best).toBe(2);
});
it('opens from the map, restores Start and supports a fresh deep link', async () => {
  const page = render(<WorldEstate />);
  const length = history.length;
  expect(document.querySelectorAll('.case-entry')).toHaveLength(6);
  fireEvent.click(document.querySelector('.case-pin[data-place=C]')!);
  await screen.findByText(en.cases.who);
  expect(location.search).toBe('?case=eight-cars');
  expect(history.length).toBe(length + 1);
  await act(async () => history.back());
  await screen.findByText(en.cases.section);
  page.unmount();
  history.replaceState(null, '', '/?case=eight-cars');
  render(<WorldEstate />);
  await screen.findByText(en.cases.who);
  const settings = screen.getByRole('button', { name: 'Settings EN' });
  fireEvent.click(settings);
  fireEvent.keyDown(screen.getByRole('button', { name: 'USD' }), { key: 'Escape' });
  expect(settings).toHaveFocus();
  expect(location.search).toBe('?case=eight-cars');
  fireEvent.keyDown(window, { key: 'Escape' });
  expect(location.search).toBe('');
  expect(screen.getByText(en.cases.section)).toBeVisible();
});
it.each([
  ['en', en],
  ['pl', pl],
] as const)('plays a whole night and wins a retry in %s', async (language, copy) => {
  await i18n.changeLanguage(language);
  const record = vi.fn<(n: number) => void>();
  const { container } = render(
    <Case
      next={{ title: 'Next', icon: 'chevronRight', open: () => {} }}
      item={cases[0]}
      record={record}
      leave={() => {}}
    />,
  );
  const c = copy.cases;
  await screen.findByText(c.who);
  expect((await axe.run(container)).violations).toEqual([]);
  const button = (name: string) => fireEvent.click(screen.getByRole('button', { name }));
  vi.useFakeTimers();
  button(c.run);
  await act(async () => vi.advanceTimersByTimeAsync(10000));
  expect(screen.getByRole('heading', { level: 2 })).toHaveTextContent('23:00');
  await act(async () => vi.advanceTimersByTimeAsync(10000));
  expect(record).toHaveBeenCalledWith(2);
  expect(container.querySelector('.outcome-cause,.outcome-why')).toHaveTextContent(
    language === 'en' ? '15.5' : '15,5',
  );
  const title = screen.getByRole('heading', { level: 2 });
  expect(title).toHaveFocus();
  expect(title).toHaveAccessibleName(
    language === 'en' ? 'Not this time, 2 of 3 stars' : 'Nie udało się, gwiazdki 2 z 3',
  );
  const tip = container.querySelector('.outcome-hint')!.textContent;
  button(i18n.t('outcome.change', { ns: 'world' }));
  expect(document.activeElement).toHaveAccessibleDescription(tip);
  expect(screen.getByRole('slider')).toHaveValue('4');
  expect(screen.getByRole('radio', { name: c.EARLIEST })).toBeChecked();
  fireEvent.click(screen.getByRole('radio', { name: c.LEAST_SLACK }));
  fireEvent.change(screen.getByRole('slider'), { target: { value: '3' } });
  expect(container.querySelector('.outcome-hint')).toHaveTextContent(tip);
  button(c.run);
  button(copy.game.skip);
  expect(record).toHaveBeenCalledWith(3);
  expect(screen.getByText(c.back)).toBeVisible();
  expect(container.querySelector('.outcome')).toHaveTextContent(
    language === 'en' ? 'zł 0.70' : '0,70 zł',
  );
  vi.useRealTimers();
  expect((await axe.run(container)).violations).toEqual([]);
});

it.each([
  ['FULL', 40, 'connection', '160 / 124 kW', '22:00'],
  ['EQUAL', 38, 'cars', '14.6 kWh', '05:30'],
  ['LEAST_SLACK', 40, 'cars', '0.9 kWh', '05:30'],
  ['LEAST_SLACK', 48, 'cars', en.cases.several, '05:30'],
  ['LEAST_SLACK', 36, 'bill', 'zł 0.76 / zł 0.75/kWh', '05:15'],
] as const)('shows the leading cause for %s at step %i', async (rule, start, goal, value, time) => {
  const { container } = render(
    <Case
      next={{ title: 'Next', icon: 'chevronRight', open: () => {} }}
      item={cases[0]}
      record={() => {}}
      leave={() => {}}
    />,
  );
  fireEvent.click(await screen.findByRole('radio', { name: en.cases[rule] }));
  fireEvent.change(screen.getByRole('slider'), { target: { value: String((start - 32) / 2) } });
  fireEvent.click(screen.getByText(en.cases.run));
  fireEvent.click(screen.getByText(en.game.skip));
  expect(container.querySelector('.outcome-row[data-state=no]')).toHaveTextContent(value);
  expect(container.querySelector('.case-sun')).toHaveTextContent(time);
  expect(screen.getByRole('heading', { level: 2 })).toHaveTextContent('Not this time');
  expect(
    screen.getByText(en.cases.goals[goal], { selector: '.outcome-row b' }).parentElement,
  ).toHaveAttribute('data-state', 'no');
  expect(container.querySelectorAll('.bay-number')).toHaveLength(goal === 'connection' ? 8 : 0);
  expect(container.querySelectorAll('.bay-mark')).toHaveLength(goal === 'connection' ? 0 : 8);
  expect(container.querySelector('.case-box[data-over=true]') !== null).toBe(goal === 'connection');
});

it('keeps the lost price and limit distinct across currency changes', async () => {
  history.replaceState(null, '', '/?case=eight-cars');
  const { container } = render(<WorldEstate />);
  fireEvent.click(await screen.findByRole('radio', { name: en.cases.LEAST_SLACK }));
  fireEvent.change(screen.getByRole('slider'), { target: { value: '2' } });
  fireEvent.click(screen.getByText(en.cases.run));
  fireEvent.click(screen.getByText(en.game.skip));
  const click = (name: string) => fireEvent.click(screen.getByRole('button', { name }));
  click('Settings EN');
  const loss = container.querySelector('.outcome-row[data-state=no]');
  click('EUR');
  expect(loss).toHaveTextContent('€0.191 / €0.188/kWh');
  click('USD');
  expect(loss).toHaveTextContent('$0.191 / $0.188/kWh');
  click('PLN');
  expect(loss).toHaveTextContent('zł 0.76 / zł 0.75/kWh');
});

it('uses API positions when settings are reversed and hours cross midnight', async () => {
  await i18n.changeLanguage('en');
  const hours = [15, 16, 17, 18, 19, 20, 21, 22, 23, 0, 1, 2];
  const replay = {
    ...data,
    settings: [data.settings[0], { key: 'hour', values: hours }],
    choices: [defaultChoice, sample(2, 9, 0.6, defaultChoice.scores[1]!.cause)],
  };
  vi.mocked(fetch).mockResolvedValueOnce(Response.json(replay));
  const item: (typeof cases)[0] = {
    ...cases[0],
    present(game) {
      const copy = cases[0].present(game);
      const [rules, time] = copy.settings;
      time.labels = hours.map((n) => String(n).padStart(2, '0') + ':00');
      copy.settings = [time, rules];
      return copy;
    },
  };
  const { container } = render(
    <Case
      next={{ title: 'Next', icon: 'chevronRight', open: () => {} }}
      item={item}
      record={() => {}}
      leave={() => {}}
    />,
  );
  const slider = await screen.findByRole('slider');
  expect(slider).toHaveValue('4');
  fireEvent.change(slider, { target: { value: '9' } });
  expect(slider).toHaveAttribute('aria-valuetext', '00:00');
  fireEvent.click(screen.getByText(en.cases.run));
  expect(container.querySelector('.case-previous')).toHaveTextContent(
    '00:00 · ' + en.cases.EARLIEST,
  );
  fireEvent.click(screen.getByText(en.game.skip));
  expect(container.querySelector('.case-panel h2')).toHaveTextContent('Not this time');
  expect(isOverload('export')).toBe(true);
});
