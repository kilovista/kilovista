// SPDX-FileCopyrightText: 2026 Kilovista contributors
// SPDX-License-Identifier: Apache-2.0

import { fireEvent, render, screen } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { i18n } from '../../i18n';
import type { CaseChoice, CaseReplay } from '../../api/client';
import { checkTip } from './case-hint.test-support';
import Case from './Case';
import { cases } from './cases';
import { Vector3 } from 'three';
import { caseSky } from './use-case';
import { cableFlow, houseTurn, sunDirection, reading, type Direction } from './case-roof';
import { home, lots } from './roof-model';

// WorldCases.replay("east-west-roof") in API order. Scores to seven decimal
// places, missed goals and export step, then madeW and gridW at noon and
// at the decisive step. The browser test plays all 96 rows.
const rows = [
  [
    [9443.137801, 110.229015, 0.1033281],
    ['generation evening', 0],
    [12258, -4524, 12258, -4524],
  ],
  [
    [18025.886326, 183.715025, 0.1722134],
    ['generation evening', 0],
    [20430, -12696, 20430, -12696],
  ],
  [
    [26608.634851, 257.201035, 0.2410988],
    ['evening', 0],
    [28601, -20868, 990, 15762],
  ],
  [
    [35278.6298606, 330.687045, 0.3099842],
    ['export evening', 87],
    [36773, -29039, 39140, -35279],
  ],
  [
    [43976.3849172, 404.173055, 0.3788695],
    ['export evening', 87],
    [44945, -37211, 47838, -43976],
  ],
  [
    [8634.3264165, 123.7507501, 0.1814248],
    ['generation evening', 0],
    [14441, -6707, 14441, -6707],
  ],
  [
    [17631.4063198, 206.2512502, 0.3023747],
    ['generation evening', 0],
    [24069, -16335, 24069, -16335],
  ],
  [
    [27028.5469306, 288.7517503, 0.4087674],
    ['evening', 0],
    [33696, -25963, 990, 15762],
  ],
  [
    [36579.6783945, 371.2522504, 0.488364],
    ['export evening', 5],
    [43324, -35590, 43023, -36580],
  ],
  [
    [46177.0251877, 453.7527505, 0.5532689],
    ['export', 4],
    [52951, -45218, 53050, -46177],
  ],
  [
    [9086.1039896, 109.6730394, 0.3583531],
    ['generation evening', 0],
    [10503, -2769, 10503, -2769],
  ],
  [
    [17819.8456949, 182.788399, 0.5622699],
    ['generation', 0],
    [17505, -9771, 17505, -9771],
  ],
  [
    [26553.5874001, 255.9037586, 0.6934007],
    ['', 0],
    [24507, -16773, 24507, -16773],
  ],
  [
    [35287.3291054, 329.0191182, 0.780366],
    ['export', 11],
    [31509, -23775, 39302, -35287],
  ],
  [
    [44021.0708106, 402.1344778, 0.8401295],
    ['export', 11],
    [38511, -30777, 48036, -44021],
  ],
  [
    [6063.7393846, 110.0563115, 0.2311566],
    ['generation evening', 0],
    [11381, -3647, 11381, -3647],
  ],
  [
    [12967.2661751, 183.4271858, 0.3852609],
    ['generation evening', 0],
    [18968, -11235, 18968, -11235],
  ],
  [
    [20149.026455, 256.7980601, 0.5244605],
    ['', 0],
    [26556, -18822, 26556, -18822],
  ],
  [
    [27542.2225933, 330.1689344, 0.6288481],
    ['', 0],
    [34143, -26409, 34143, -26409],
  ],
  [
    [35018.0849792, 403.5398087, 0.7095636],
    ['export', 5],
    [41731, -33997, 41461, -35018],
  ],
] as const;
const directions: Direction[] = ['EAST', 'SOUTH', 'WEST', 'SPLIT'];
const counts = [6, 10, 14, 18, 22];
const choices = rows.map(
  ([values, [lost, peak], [made, grid, endMade, endGrid]], i): CaseChoice => {
    const scores = values.map((value, index) => {
      const key = ['export', 'generation', 'evening'][index]!;
      const earned = !lost.includes(key);
      const step = [peak, 96, 32][index]!;
      const amount = Math.abs(value - [30000, 240, 0.5][index]!);
      return { value, earned, cause: earned ? null : { key, step, subject: 0, amount } };
    });
    const step = (scores.find((s) => !s.earned)?.cause?.step ?? 96) % 96;
    const madeW: number[] = [made],
      gridW: number[] = [grid];
    madeW[step] = endMade;
    gridW[step] = endGrid;
    return {
      positions: [Math.floor(i / 5), i % 5],
      scores,
      series: { madeW, gridW },
      details: {},
      year: '',
    };
  },
);
const data: CaseReplay = {
  id: 'east-west-roof',
  startStep: 0,
  endStep: 96,
  stepMinutes: 15,
  choices,
  settings: [
    { key: 'direction', values: directions },
    { key: 'panelsPerRoof', values: counts },
  ],
  goals: [
    { key: 'exportW', limit: 30000, comparison: '<=' },
    { key: 'madeKwh', limit: 240, comparison: '>=' },
    { key: 'eveningShare', limit: 0.5, comparison: '>=' },
  ],
  facts: { azimuth100: [16441, 17108], loadW: [7734, 8164] },
};
afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});
it('interpolates through the reversal and wraps back to the noon reading', () => {
  // South 14, 17:00 and 17:15, then the last and first gridW samples.
  expect(reading([-3188, 11], 0.5)).toBe(-1588.5);
  expect(reading([-3188, 11], 1)).toBe(11);
  expect(reading([-25963, -26047], 1.5)).toBe(-26005);
  expect(reading([-25963, -26047], 2)).toBe(-25963);
});

it('keeps the summer sun through dinner and switches at sunset', () => {
  expect(caseSky('SUMMER', 32)).toBe('sun');
  expect(caseSky('SUMMER', 36)).toBe('moon');
  expect(caseSky('SUMMER', 44)).toBe('moon');
  expect(caseSky('AUTUMN', 32)).toBe('moon');
  expect(caseSky('WINTER', 32)).toBe('moon');
});

it('keeps the same area per module when turning or splitting the roof', () => {
  for (const count of counts) {
    for (const direction of directions) {
      const { m, faces } = home(direction, count);
      for (const panel of m.solid.slice(-count)) {
        expect(panel[5]).toBe(12.5);
        expect(panel[3] * panel[5]).toBeCloseTo((88 * 12.5) / count);
      }
      for (const face of faces) {
        expect(face[3] * face[5]).toBeCloseTo((88 / count - 0.65) * (12.5 - 0.72));
      }
    }
  }
});

it('aligns the rotated panel normals, solar bearings and street arrows', () => {
  const east = sunDirection(9000);
  const west = sunDirection(27000);
  expect(east.x).toBeCloseTo(1);
  expect(west.x).toBeCloseTo(-1);
  const bearings = { EAST: east, WEST: west, SOUTH: { x: 0, z: 1 } };
  for (const direction of directions) {
    const { faces } = home(direction, 14);
    for (const [i, face] of faces.entries()) {
      const normal = new Vector3(0, 1, 0)
        .applyAxisAngle(new Vector3(1, 0, 0), face[7]!)
        .applyAxisAngle(new Vector3(0, 1, 0), houseTurn(direction));
      const bearing = direction === 'SPLIT' ? (i < 7 ? east : west) : bearings[direction];
      expect(normal.x).toBeCloseTo(bearing.x * Math.SQRT1_2);
      expect(normal.z).toBeCloseTo(bearing.z * Math.SQRT1_2);
    }
  }
  expect(cableFlow(-42, 30000).arrow).toBe(-1);
  expect(cableFlow(0, 30000).arrow).toBe(0);
  expect(cableFlow(3056, 30000).arrow).toBe(1);
});

it('fits every module on the correct slope on all eight houses', () => {
  expect(lots).toHaveLength(8);
  for (const direction of directions) {
    for (const count of counts) {
      const { faces } = home(direction, count);
      expect(faces).toHaveLength(count);
      expect(new Set(faces.map((part) => part.slice(0, 3).join(','))).size).toBe(count);
      const negative = faces.filter((part) => part[2] < 0);
      expect(negative).toHaveLength(
        direction === 'SPLIT' ? count / 2 : direction === 'EAST' ? count : 0,
      );
      for (const [x, , z, w, , d] of faces) {
        expect(Math.abs(x) + w / 2).toBeLessThan(24);
        expect(Math.abs(z) + d / Math.sqrt(8)).toBeLessThan(22);
        expect(Math.abs(z) - d / Math.sqrt(8)).toBeGreaterThan(0);
      }
    }
  }
});
function verdict(pl: boolean, lost: string, time: string) {
  if (lost.startsWith('export')) {
    return pl
      ? `O ${time} panele oddawały do sieci więcej, niż wytrzyma kabel.`
      : `At ${time} the panels sent back more than the cable can carry.`;
  }
  if (lost.startsWith('generation')) {
    return pl
      ? 'Paneli było za mało, żeby zebrać 240 kWh na dobę.'
      : 'There were too few panels to make 240 kWh a day.';
  }
  if (lost) {
    return pl
      ? 'Od 17:00 do 20:00 panele łapały za mało słońca.'
      : 'From 17:00 to 20:00 the panels caught too little sun.';
  }
  return pl
    ? 'Panele działały jeszcze przy kolacji, a kabel wytrzymał.'
    : 'The panels still worked at dinner, and the cable held.';
}

const tips = [
  ['add', '6'],
  ['add', '10'],
  ['turn'],
  ['remove', '18'],
  ['remove', '22'],
  ['add', '6'],
  ['add', '10'],
  ['turn'],
  ['remove', '18'],
  ['remove', '22'],
  ['add', '6'],
  ['add', '10'],
  null,
  ['remove', '18'],
  ['remove', '22'],
  ['add', '6'],
  ['add', '10'],
  null,
  null,
  ['remove', '22'],
] as const;

it.each(['en', 'pl'])('presents all twenty server verdicts in %s', async (lang) => {
  await i18n.changeLanguage(lang);
  vi.stubGlobal('fetch', async () => Response.json(data));
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null);
  const pl = lang === 'pl';
  const won = [];
  for (const [i, [[power, energy, share], [lost, peak], [, , , grid]]] of rows.entries()) {
    const record = vi.fn<(score: number) => void>();
    const { container, unmount } = render(
      <Case
        next={{ title: 'Next', icon: 'chevronRight', open: () => {} }}
        item={cases[2]}
        record={record}
        leave={() => {}}
      />,
    );
    await screen.findByText(pl ? 'W którą stronę' : 'Which way');
    await screen.findByText(/26[.,]0 kW/);
    const radios = screen.getAllByRole('radio');
    fireEvent.click(radios[Math.floor(i / 5)]!);
    fireEvent.click(radios[4 + (i % 5)]!);
    const primary = () => fireEvent.click(container.querySelector('.case-panel .game-entry')!);
    expect(container).not.toHaveTextContent('NaN');
    primary();
    expect(container).not.toHaveTextContent('NaN');
    primary();
    expect(container).not.toHaveTextContent('NaN');
    const decimal = (n: number) => (n / 1000).toFixed(1).replace('.', pl ? ',' : '.');
    const p = decimal(power),
      e = Math.round(energy),
      s = Math.round(share * 100);
    const time = { 4: '13:00', 5: '13:15', 11: '14:45', 87: '09:45', 0: '' }[peak];
    checkTip(container, tips[i]!);
    const why = verdict(pl, lost, time);
    const heading = screen.getByRole('heading', { level: 2 });
    expect(heading).toHaveFocus();
    expect(heading).toHaveTextContent(
      i18n.t(lost ? 'outcome.lost' : 'outcome.won', { ns: 'world' }),
    );
    expect(container.querySelector('.outcome-cause,.outcome-why')).toHaveTextContent(why);
    const stars = ['export', 'generation', 'evening'].map((k) => !lost.includes(k));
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
    ).toEqual([
      p + ' / 30 kW',
      e + (stars[1] ? '' : ' / 240') + ' kWh',
      s + (!stars[2] ? '% / 50%' : pl ? '% ze słońca' : '% solar'),
    ]);
    expect(container.querySelector('.roof-flow')).toHaveTextContent(decimal(Math.abs(grid)));
    if (!lost) {
      won.push(i);
    }
    unmount();
  }
  expect(won).toEqual([12, 17, 18]);
});
