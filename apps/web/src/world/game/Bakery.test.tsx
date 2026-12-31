// SPDX-FileCopyrightText: 2026 Kilovista contributors
// SPDX-License-Identifier: Apache-2.0

import { fireEvent, render, screen } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { OrthographicCamera, Vector3 } from 'three';
import { frame, departureDistance } from './BakeryScene';
import { i18n } from '../../i18n';
import type { CaseChoice, CaseReplay } from '../../api/client';
import Case from './Case';
import { cases } from './cases';

// GET /api/v1/cases/dearest-quarter-hour in API order, scores to four decimals,
// failed goals (B/V/M), charging W at start, 03:00 and 04:45, then Wh at 05:00 and 03:00.
const rows = [
  [16, -59.148, 9395.3755, 'BV', 13760, 0, 0, 147852, 147852],
  [6, 29.052, 10586.4555, 'B', 21760, 0, 0, 207000, 207000],
  [-4, 127.827, 11200.0555, 'M', 29760, 0, 0, 207000, 207000],
  [-7.4, 175.68, 12079.5575, 'M', 33000, 0, 0, 207000, 207000],
  [-14, 192.375, 12865.4875, 'M', 33000, 0, 0, 207000, 207000],
  [16, -71.532, 9125.5195, 'BV', 13760, 0, 0, 135468, 135468],
  [6, 9.468, 10537.2075, 'B', 21760, 0, 0, 207000, 207000],
  [-4, 101.043, 11182.1995, 'M', 29760, 0, 0, 207000, 207000],
  [-7.4, 145.98, 12059.7575, 'M', 33000, 0, 0, 207000, 207000],
  [-14, 162.675, 12846.2875, 'M', 33000, 0, 0, 207000, 207000],
  [16, -83.916, 8855.6635, 'BV', 13760, 0, 0, 123084, 123084],
  [6, -10.116, 10124.8635, 'BV', 21760, 0, 2000, 196884, 195084],
  [-4, 74.259, 11164.3435, 'M', 29760, 0, 0, 207000, 207000],
  [-7.4, 116.28, 12039.9575, 'M', 33000, 0, 0, 207000, 207000],
  [-14, 132.975, 12826.4875, 'M', 33000, 0, 0, 207000, 207000],
  [16, -96.3, 8585.8075, 'BV', 14400, 0, 0, 110700, 110700],
  [6, -29.7, 9706.2075, 'BV', 22400, 0, 2000, 177300, 175500],
  [-4, 47.475, 10882.0075, '', 30400, 0, 0, 207000, 207000],
  [-7.4, 86.58, 11880.9575, 'M', 33000, 0, 0, 207000, 207000],
  [-14, 103.275, 12667.4875, 'M', 33000, 0, 0, 207000, 207000],
  [16, -109.26, 8157.8875, 'BV', 14400, 0, 0, 97740, 97740],
  [6, -49.86, 9275.6475, 'BV', 22400, 0, 2000, 157140, 155340],
  [-4, 20.115, 10320.8875, '', 30400, 0, 0, 207000, 207000],
  [-7.4, 56.88, 11286.9575, 'M', 33000, 0, 0, 207000, 207000],
  [-14, 73.575, 12073.4875, 'M', 33000, 0, 0, 207000, 207000],
  [16, -122.22, 7611.6475, 'BV', 14400, 0, 0, 84780, 84780],
  [6, -70.02, 8845.0875, 'BV', 22400, 0, 2000, 136980, 135180],
  [-0.8, -7.245, 9834.9375, 'V', 30400, 3200, 10000, 199755, 185580],
  [-7.4, 27.18, 10692.9575, '', 33000, 6200, 0, 207000, 205605],
  [-14, 43.875, 11479.4875, 'M', 33000, 0, 0, 207000, 207000],
  [16, -135.18, 7065.4075, 'BV', 5600, 0, 0, 71820, 71820],
  [6, -90.18, 8414.5275, 'BV', 13600, 0, 2000, 116820, 115020],
  [-0.8, -34.605, 9255.5775, 'V', 21600, 3200, 10000, 172395, 158220],
  [-2.8, -2.52, 10212.2775, 'V', 29600, 11200, 18000, 204480, 175905],
  [-4.8, 14.175, 11115.4875, 'M', 33000, 19200, 0, 207000, 178200],
  [16, -142.2, 6527.0875, 'BV', 14400, 0, 0, 64800, 64800],
  [6, -104.4, 7991.8875, 'BV', 22400, 0, 2000, 102600, 100800],
  [-0.8, -56.025, 8684.1375, 'V', 30400, 3200, 10000, 150975, 136800],
  [-2.8, -29.925, 9601.5375, 'V', 33000, 11200, 18000, 177075, 148500],
  [-4.8, -15.525, 10511.1375, 'V', 33000, 19200, 26000, 191475, 148500],
  [16, -155.16, 6253.9675, 'BV', 14400, 0, 0, 51840, 51840],
  [6, -124.56, 7609.5675, 'BV', 22400, 0, 2000, 82440, 80640],
  [-0.8, -83.385, 8665.8975, 'V', 30400, 3200, 10000, 123615, 109440],
  [-2.8, -59.625, 9581.7375, 'V', 33000, 11200, 18000, 147375, 118800],
  [-4.8, -45.225, 10491.3375, 'V', 33000, 19200, 26000, 161775, 118800],
  [16, -168.12, 5980.8475, 'BV', 14400, 0, 0, 38880, 38880],
  [6, -144.72, 7192.4475, 'BV', 22400, 0, 2000, 62280, 60480],
  [-0.8, -110.745, 8571.0975, 'V', 30400, 3200, 10000, 96255, 82080],
  [-2.8, -89.325, 9561.9375, 'V', 33000, 11200, 18000, 117675, 89100],
  [-4.8, -74.925, 10471.5375, 'V', 33000, 19200, 26000, 132075, 89100],
  [16, -181.08, 5707.7275, 'BV', 14400, 0, 0, 25920, 25920],
  [6, -164.88, 6775.3275, 'BV', 22400, 0, 2000, 42120, 40320],
  [-0.8, -138.105, 8009.9775, 'V', 30400, 3200, 10000, 68895, 54720],
  [-2.8, -119.025, 9263.7375, 'V', 33000, 11200, 18000, 87975, 59400],
  [-4.8, -104.625, 10312.5375, 'V', 33000, 19200, 26000, 102375, 59400],
  [16, -194.04, 5434.6075, 'BV', 14400, 0, 0, 12960, 12960],
  [6, -185.04, 6358.2075, 'BV', 22400, 0, 2000, 21960, 20160],
  [-0.8, -165.465, 7448.8575, 'V', 30400, 3200, 10000, 41535, 27360],
  [-2.8, -148.725, 8669.7375, 'V', 33000, 11200, 18000, 58275, 29700],
  [-4.8, -134.325, 9718.5375, 'V', 33000, 19200, 26000, 72675, 29700],
] as const;
const hours = [15, 16, 17, 18, 19, 20, 21, 22, 23, 0, 1, 2],
  orders = [20, 30, 40, 50, 60];
const choices = rows.map(
  ([excess, margin, bill, failed, start, oven, last, wh, beforeOvens], i): CaseChoice => {
    const hour = Math.floor(i / 5);
    const vansW: number[] = [];
    vansW[12 + hour * 4] = start;
    vansW[60] = oven;
    vansW[67] = last;
    const vansWh: number[] = [];
    vansWh[59] = beforeOvens;
    vansWh[67] = wh;
    vansWh[95] = wh;
    const causes = [
      { key: 'overload', step: 60, amount: excess, subject: 0 },
      { key: 'route', step: 68, amount: -margin, subject: 0 },
      { key: 'budget', step: 96, amount: bill - 11000, subject: 0 },
    ];
    return {
      positions: [hour, i % 5],
      series: { vansW, vansWh },
      year: '',
      details: {},
      scores: [excess, margin, bill].map((value, j) => {
        const earned = !failed.includes('BVM'[j]!);
        return { value, earned, cause: earned ? null : causes[j]! };
      }),
    };
  },
);
const bakeryW = Array<number>(96).fill(2800);
bakeryW.fill(2000, 24, 60);
bakeryW.fill(13000, 36, 39);
bakeryW[60] = 36000;
bakeryW.fill(31750, 61, 64);
bakeryW.fill(27500, 64, 68);
bakeryW.fill(19000, 68, 72);
bakeryW.fill(19800, 72, 80);
const data: CaseReplay = {
  id: 'dearest-quarter-hour',
  startStep: 0,
  endStep: 96,
  stepMinutes: 15,
  choices,
  settings: [
    { key: 'hour', values: hours },
    { key: 'orderKw', values: orders },
  ],
  goals: [
    { key: 'excessKw', limit: 0, comparison: '<=' },
    { key: 'marginKwh', limit: 0, comparison: '>=' },
    { key: 'bill', limit: 11000, comparison: '<' },
  ],
  facts: {
    bakeryW,
    ovenW: bakeryW.map((w, i) => (i >= 60 && i < 80 ? w - (i < 72 ? 2000 : 2800) : 0)),
  },
};
afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

function verdict(pl: boolean, failed: string, o: number) {
  const copy = pl
    ? [
        'O 03:00 same piece potrzebowały więcej mocy, niż zamówiono.',
        'Piece ruszyły o 03:00, zanim auta były pełne.',
        o === 40
          ? 'Długie ładowanie przed 22:00 podniosło rachunek ponad 11 000 zł.'
          : `Przy zamówionych ${o} kW miesiąc kosztował ponad 11 000 zł.`,
        'Auta naładowały się prawie w całości, zanim ruszyły piece.',
      ]
    : [
        'At 03:00 the ovens alone needed more power than you ordered.',
        'The ovens came on at 03:00, before the vans were full.',
        o === 40
          ? 'Long charging before 22:00 pushed the bill over zł 11,000.'
          : `With ${o} kW ordered, the month cost over zł 11,000.`,
        'The vans did almost all their charging before the ovens came on.',
      ];
  return copy[failed ? 'BVM'.indexOf(failed[0]!) : 3]!;
}
function cost(pl: boolean, failed: string, bill: number) {
  const b = String(Math.round(bill)).replace(/(\d)(\d{3})$/, pl ? '$1 $2' : '$1,$2');
  const target = pl ? ' / 11 000 zł' : ' / zł 11,000';
  return (pl ? b + ' zł' : 'zł ' + b) + (failed.includes('M') ? target : '');
}

function expected(
  pl: boolean,
  failed: string,
  o: number,
  excess: number,
  margin: number,
  bill: number,
) {
  const p = String(Math.round((o + excess) * 10) / 10).replace('.', pl ? ',' : '.');
  const b = cost(pl, failed, bill);
  const e = (-margin).toFixed(1).replace('.', pl ? ',' : '.');
  const why = verdict(pl, failed, o);
  const full = pl ? 'pełne do 05:00' : 'full by 05:00';
  const short = pl ? `Brakuje ${e} kWh` : `${e} kWh short`;
  const values = [p + ' / ' + o + ' kW', failed.includes('V') ? short : full, b];
  const time = failed.startsWith('B') ? '03:00' : failed.startsWith('V') ? '05:00' : '12:00';
  return { why, values, time };
}

it.each([
  [913, 842],
  [647, 718],
  [647, 1316],
])('clears the last van at %i × %i', (width, height) => {
  const view = new OrthographicCamera(-width / 2, width / 2, height / 2, -height / 2);
  frame(view, width, height);
  view.updateMatrixWorld();
  // The upper rear corner of the leftmost box is the last point to leave.
  const rear = new Vector3(
    -46 - 9.3,
    1.5 + 22.25 * 0.92,
    62 - 21 * 0.92 + departureDistance(width, height),
  );
  expect(rear.project(view).y).toBeLessThan(-1);
});

function checkMeter(
  container: HTMLElement,
  i: number,
  pl: boolean,
  order: number,
  result: string,
  value: string,
) {
  const [, , , , , oven, last] = rows[i]!;
  const overload = result.startsWith('B');
  const route = result === 'V';
  const power = overload ? 36 + oven / 1000 : route ? 27.5 + last / 1000 : 2.8;
  const reading = String(power).replace('.', pl ? ',' : '.');
  const meter = container.querySelector('.bakery-meter')!;
  expect(meter.querySelector('strong')?.textContent).toBe(reading + ' / ' + order + ' kW');
  expect(meter.getAttribute('data-over')).toBe(String(overload));
  expect(container.querySelector('.vans-tag span')?.textContent).toBe(
    expectedTag(pl, rows[i]![8], overload, route, value),
  );
}

function expectedTag(pl: boolean, wh: number, overload: boolean, route: boolean, value: string) {
  const full = pl ? 'Pełne do 05:00' : 'Full by 05:00';
  const energy = String(Math.round(wh / 100) / 10).replace('.', pl ? ',' : '.');
  return overload ? energy + ' / 207 kWh' : route ? value : full;
}

it('shows finite meter widths for an idle bakery and fleet', async () => {
  const idle = Array<number>(96).fill(0);
  vi.stubGlobal('fetch', async () =>
    Response.json({
      ...data,
      facts: { bakeryW: idle, ovenW: idle },
      choices: choices.map((choice) => ({
        ...choice,
        series: { ...choice.series, vansW: idle },
      })),
    }),
  );
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null);
  const { container } = render(
    <Case
      next={{ title: 'Next', icon: 'chevronRight', open: () => {} }}
      item={cases[3]}
      record={() => {}}
      leave={() => {}}
    />,
  );
  await screen.findByText('0 / 50 kW');
  const widths = [...container.querySelectorAll<HTMLElement>('.bakery-scale div')];
  expect(widths.map((bar) => bar.style.width)).toEqual(['0%', '0%']);
});

it('only explains a route loss when the vans were still charging at 03:00', () => {
  const routes = choices.filter((_, i) => rows[i]![3] === 'V');
  expect(routes).toHaveLength(18);
  for (const choice of routes) {
    expect(choice.series.vansWh![59]).toBeLessThan(207000);
  }
  expect(rows.filter((row) => row[3].startsWith('B'))).toHaveLength(24);
});

it.each(['en', 'pl'])(
  'checks all 60 bakery answers in %s',
  async (lang) => {
    await i18n.changeLanguage(lang);
    vi.stubGlobal('fetch', async () => Response.json(data));
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null);
    const pl = lang === 'pl';
    const winners = [];
    for (const [i, [excess, margin, bill, failed]] of rows.entries()) {
      const record = vi.fn<(score: number) => void>();
      const { container, unmount } = render(
        <Case
          next={{ title: 'Next', icon: 'chevronRight', open: () => {} }}
          item={cases[3]}
          record={record}
          leave={() => {}}
        />,
      );
      const slider = await screen.findByRole('slider');
      await screen.findByText('35 / 50 kW');
      const hour = Math.floor(i / 5);
      const o = orders[i % 5]!;
      fireEvent.change(slider, { target: { value: String(hour) } });
      fireEvent.click(container.querySelectorAll('input[type=radio]')[i % 5]!);
      for (let n = 0; n < 2; n++) {
        expect(container).not.toHaveTextContent('NaN');
        fireEvent.click(container.querySelector('.case-panel .game-entry')!);
      }
      expect(container).not.toHaveTextContent('NaN');
      const { why, values, time } = expected(pl, failed, o, excess, margin, bill);
      checkMeter(container, i, pl, o, failed, values[1]!);
      const heading = container.querySelector('.case-panel h2')!;
      expect(heading).toHaveFocus();
      expect(heading).toHaveTextContent(
        failed ? (pl ? 'Nie udało się' : 'Not this time') : pl ? 'Udało się!' : 'You did it!',
      );
      expect(container.querySelector('.outcome-cause,.outcome-why')).toHaveTextContent(why);
      const stars = ['B', 'V', 'M'].map((key) => !failed.includes(key));
      expect(
        [...container.querySelectorAll('.outcome-row')].map(
          (el) => el.getAttribute('data-state') === 'ok',
        ),
      ).toEqual(stars);
      expect(record).toHaveBeenCalledWith(stars.filter(Boolean).length);
      expect(
        [...container.querySelectorAll('.outcome-value')].map((el) =>
          el.textContent.replaceAll('\u00a0', ' '),
        ),
      ).toEqual(values);
      expect(container.querySelector('.bakery-meter time')?.textContent).toBe(time);
      if (!failed) {
        winners.push([hours[hour], o]);
      }
      unmount();
    }
    expect(winners).toEqual([
      [18, 40],
      [19, 40],
      [20, 50],
    ]);
  },
  30000,
);
