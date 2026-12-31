// SPDX-FileCopyrightText: 2026 Kilovista contributors
// SPDX-License-Identifier: Apache-2.0

import { fireEvent, render, screen } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { i18n } from '../../i18n';
import type { CaseChoice, CaseReplay } from '../../api/client';
import { checkTip } from './case-hint.test-support';
import Case from './Case';
import { Vector3 } from 'three';
import { hatchback } from './car';
import { view, garden, grove, ribbon } from './nurse-model';
import { cases } from './cases';
import { nightSample, tripWh } from './case-nurse';

const tips = [
  ['keep', '10 kWh'],
  ['keep', '13 kWh'],
  ['later', '22:00'],
  ['later', '22:00'],
  ['later', '22:00'],
  ['keep', '10 kWh'],
  ['keep', '13 kWh'],
  ['later', '23:00'],
  ['later', '23:00'],
  ['later', '23:00'],
  ['keep', '10 kWh'],
  ['keep', '13 kWh'],
  null,
  ['give', '19 kWh'],
  ['give', '22 kWh'],
  ['keep', '10 kWh'],
  ['keep', '13 kWh'],
  null,
  ['give', '19 kWh'],
  ['give', '22 kWh'],
  ['keep', '10 kWh'],
  ['keep', '13 kWh'],
  ['earlier', '02:00'],
  ['give', '19 kWh'],
  ['give', '22 kWh'],
] as const;

// GET /api/v1/cases/nurse-on-call in API order. Scores to four decimals,
// failed goals, night, call step and pre-call Wh. Only counts and the
// selected dot are retained in this compact calendar.
const rows = [
  [25.0, 12.0488, 1424.4202, 'RO', 19, 40, 10000],
  [21.0, 12.0488, 1154.4326, 'RO', 237, 20, 10240],
  [3.0, 12.0488, 834.9714, 'O', 237, 20, 10240],
  [3.0, 12.0488, 420.1482, 'OS', 237, 20, 10240],
  [3.0, 12.0488, 0.0, 'OS', 237, 20, 10240],
  [36.0, 11.0017, 1263.5462, 'RO', 19, 40, 10000],
  [25.0, 11.0017, 1098.5771, 'RO', 237, 20, 10240],
  [3.0, 11.0017, 834.9714, 'O', 237, 20, 10240],
  [3.0, 11.0017, 420.1482, 'OS', 237, 20, 10240],
  [3.0, 11.0017, 0.0, 'OS', 237, 20, 10240],
  [46.0, 8.9782, 1089.1748, 'R', 19, 40, 10000],
  [34.0, 8.9782, 1001.8772, 'R', 237, 20, 10240],
  [3.0, 8.9782, 806.0018, '', 237, 20, 10240],
  [3.0, 8.9782, 412.672, 'S', 237, 20, 10240],
  [3.0, 8.9782, 0.0, 'S', 237, 20, 10240],
  [55.0, 8.4782, 867.1052, 'R', 213, 48, 4440],
  [40.0, 8.4782, 877.0746, 'R', 213, 48, 7440],
  [7.0, 8.4782, 758.2826, '', 237, 20, 10240],
  [4.0, 8.4782, 397.1634, 'S', 237, 20, 10240],
  [3.0, 8.4782, 0.0, 'S', 237, 20, 10240],
  [76.0, 7.9782, 461.6663, 'RS', 237, 20, 0],
  [49.0, 7.9782, 606.4975, 'R', 237, 20, 960],
  [8.0, 7.9782, 566.9435, 'S', 213, 48, 3960],
  [7.0, 7.9782, 311.8801, 'S', 213, 48, 6960],
  [6.0, 7.9782, 0.0, 'S', 213, 48, 9960],
] as const;
const hours = [22, 23, 0, 1, 2];
const reserves = [10, 13, 16, 19, 22];
const choices = rows.map(([misses, peak, saving, failed, night, step, wh], i): CaseChoice => {
  const hour = Math.floor(i / 5);
  const causes = [
    { key: 'shortfall', step, amount: 15 - wh / 1000, subject: night },
    { key: 'overload', step: 40 + 4 * hour, amount: peak - 10, subject: 1 },
    { key: 'savings', step: 96, amount: 600 - saving, subject: 0 },
  ];
  const batteryWh = Array<number>(96).fill(0);
  batteryWh[15] = 22000;
  batteryWh[step - 1] = wh;
  batteryWh[95] = 32000;
  const year = Array<string>(365).fill('R');
  for (let k = 0; k < misses; k++) {
    year[(night - 1 + k) % 365] = 'M';
  }
  return {
    positions: [hour, i % 5],
    series: { batteryWh, carW: Array<number>(96).fill(0) },
    year: year.join(''),
    details: { night, callStep: step, distanceKm: 75 },
    scores: [misses, peak, saving].map((value, j) => {
      const earned = !failed.includes('ROS'[j]!);
      return { value, earned, cause: earned ? null : causes[j]! };
    }),
  };
});
const data: CaseReplay = {
  id: 'nurse-on-call',
  startStep: 0,
  endStep: 96,
  stepMinutes: 15,
  facts: {},
  choices,
  settings: [
    { key: 'hour', values: hours },
    { key: 'reserveKwh', values: reserves },
  ],
  goals: [
    { key: 'misses', comparison: '<=', limit: 10 },
    { key: 'peakKw', comparison: '<=', limit: 10 },
    { key: 'saving', comparison: '>=', limit: 600 },
  ],
};

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

it('uses singular, few and many on the nurse board', () => {
  const pl = i18n.getFixedT('pl', 'world');
  const en = i18n.getFixedT('en', 'world');
  expect(pl('cases.nurse.why', { count: 0 })).toContain('zawsze');
  expect(pl('cases.nurse.why', { count: 1 })).toContain('1 nocą');
  expect(en('cases.nurse.why', { count: 1 })).toContain('1 night,');
  expect([1, 2, 5, 12, 24].map((count) => pl('cases.nurse.year', { count }))).toEqual([
    '1 noc',
    '2 noce',
    '5 nocy',
    '12 nocy',
    '24 noce',
  ]);
  expect(pl('cases.nurse.maxMiss', { count: 1 })).toContain('1 nieudana noc');
  expect(pl('cases.nurse.maxMiss', { count: 3 })).toContain('3 nieudane noce');
});

function reasons(
  pl: boolean,
  n: number,
  s: number,

  time: string,
) {
  const en = {
    R: 'On ' + n + ' nights the car had too little energy for the call or the next morning.',
    O: 'At ' + time + ' the house, its boiler and the car together needed too much power.',
    S: s
      ? 'Over the year the car gave the house too little energy.'
      : 'Over the year the car gave the house nothing.',
    W: 'Enough stayed in the car on all but ' + n + ' nights, and charging waited for the boiler.',
  };
  const polish = {
    R: 'W ' + n + ' nocach autu zabrakło energii na wezwanie albo na rano.',
    O: 'O ' + time + ' dom z bojlerem i auto potrzebowały razem za dużo mocy.',
    S: s
      ? 'Przez rok auto oddało domowi za mało energii.'
      : 'Przez rok auto nic nie oddało domowi.',
    W: 'Poza ' + n + ' nocami w aucie zostało dość, a ładowanie poczekało na bojler.',
  };
  return pl ? polish : en;
}
function missedNights(pl: boolean, n: number, few: boolean, failed: boolean) {
  if (failed) {
    return n + (pl ? (few ? ' noce' : ' nocy') : ' nights') + ', limit 10';
  }
  return pl ? n + (few ? ' nieudane noce' : ' nieudanych nocy') : n + ' missed nights';
}

function values(pl: boolean, n: number, few: boolean, p: string, s: number, failed: string) {
  const amount = String(Math.round(s)).replace(/(\d)(\d{3})$/, pl ? '$1 $2' : '$1,$2');
  const saved =
    (pl ? amount + ' zł' : 'zł ' + amount) +
    (failed.includes('S') ? (pl ? ' / 600 zł' : ' / zł 600') : '');
  return [
    missedNights(pl, n, few, failed.includes('R')),
    p + (failed.includes('O') ? ' / 10' : '') + ' kW',
    pl ? 'Zaoszczędzono ' + saved : saved + ' saved',
  ];
}

function expected(i: number, pl: boolean) {
  const [n, peak, s, failed, night, step, wh] = rows[i]!;
  const few = [3, 4, 34].includes(n);
  const p = peak.toFixed(1).replace('.', pl ? ',' : '.');
  const time = hours[Math.floor(i / 5)]! + ':00';
  const copy = reasons(pl, n, s, time);
  const key = (failed[0] ?? 'W') as keyof typeof copy;
  const energy = String(Math.round(wh / 100) / 10).replace('.', pl ? ',' : '.');
  const callTime = { 20: '17:00', 40: '22:00', 48: '00:00' }[step];
  return {
    n,
    key,
    failed,
    night,
    why: copy[key],
    time,
    callTime,
    values: values(pl, n, few, p, s, failed),
    reading: key === 'O' ? p + ' / 10 kW' : energy + ' / 15 kWh',
  };
}

function checkScene(root: HTMLElement, i: number, pl: boolean) {
  const { n, key, night, time, callTime, reading } = expected(i, pl);
  const board = root.querySelectorAll('.night-board span');
  expect(board[0]!.textContent).toContain(String(365 - n));
  expect(board[1]!.textContent).toContain(String(n));
  const neutral = ['S', 'W'].includes(key);
  const tag = root.querySelector('.case-sun');
  const battery = root.querySelector('.nurse-battery strong');
  const title = (pl ? 'Noc ' : 'Night ') + (key === 'O' ? 1 : night);
  const label = title + ' · ' + (key === 'O' ? time : callTime);
  expect(tag?.textContent).toBe(neutral ? undefined : label);
  expect(battery?.textContent).toBe(neutral ? undefined : reading);
  const atCall = key === 'R';
  expect(root.querySelector('.nurse-outline') !== null).toBe(atCall);
  expect(root.querySelectorAll('.load-bar span')).toHaveLength(atCall ? 2 : 0);
}

it.each(['en', 'pl'])(
  'checks the 25 years, settings and verdicts in %s',
  async (lang) => {
    await i18n.changeLanguage(lang);
    vi.stubGlobal('fetch', async () => Response.json(data));
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null);
    const pl = lang === 'pl';
    const wins = [];
    for (const [i, choice] of choices.entries()) {
      const record = vi.fn<(score: number) => void>();
      const { container, unmount } = render(
        <Case
          next={{ title: 'Next', icon: 'chevronRight', open: () => {} }}
          item={cases[4]}
          record={record}
          leave={() => {}}
        />,
      );
      await screen.findByText('10 kWh', { selector: '.nurse-battery strong' });
      const radios = container.querySelectorAll('input');
      const [hour, reserve] = choice.positions;
      fireEvent.click(radios[reserve!]!);
      fireEvent.click(radios[5 + hour!]!);
      const keep = reserves[reserve!]!;
      expect(container.querySelector('.nurse-battery strong')?.textContent).toBe(keep + ' kWh');
      const click = () => fireEvent.click(container.querySelector('.case-panel .game-entry')!);
      click();
      click();
      checkTip(container, tips[i]!);
      const { key, failed, why, values, time } = expected(i, pl);
      const stars = [...container.querySelectorAll('.outcome-row')].map(
        (e) => e.getAttribute('data-state') === 'ok',
      );
      expect(stars).toEqual(['R', 'O', 'S'].map((s) => !failed.includes(s)));
      expect(record).toHaveBeenCalledWith(3 - failed.length);
      const sentence = container.querySelector('.outcome-cause,.outcome-why')!.textContent;
      expect(sentence.replaceAll('\u00a0', ' ')).toBe(why);
      expect(sentence).not.toMatch(/\d (kW|PLN|zł)/);
      expect(container.querySelector('.outcome-verdict h2')).toHaveTextContent(
        key === 'W' ? (pl ? 'Udało się!' : 'You did it!') : pl ? 'Nie udało się' : 'Not this time',
      );
      expect(sentence.includes(time)).toBe(key === 'O');
      expect(container.querySelector('.night-board b')).toHaveTextContent(
        pl ? '365 nocy' : '365 nights',
      );
      expect(
        [...container.querySelectorAll('.outcome-value')].map((e) =>
          e.textContent.replaceAll('\u00a0', ' '),
        ),
      ).toEqual(values);
      checkScene(container, i, pl);
      if (!failed) {
        wins.push([hours[hour!], keep]);
      }
      unmount();
    }
    expect(wins).toEqual([
      [0, 16],
      [1, 16],
    ]);
  },
  30000,
);

it('stops the lead at the reserve and freezes before the trip consumes the battery', () => {
  const choice = structuredClone(choices[10]!);
  // Intervals ending 21:00 through 22:00 in the API default.
  choice.series.batteryWh!.splice(35, 5, 10584, 10000, 10000, 10000, 10000);
  choice.series.carW![36] = -2102;
  const game = {
    choice,
    phase: 'play',
    data,
    positions: choice.positions,
    elapsed: 0,
    cause: undefined,
  } as const;
  expect(nightSample(game, 81)).toMatchObject({ flow: -1, wh: 10292, called: false });
  expect(nightSample(game, 82)).toMatchObject({ flow: 0, wh: 10000, called: false });
  expect(nightSample(game, 88)).toMatchObject({ flow: 0, short: true, wh: 10000, need: 15000 });
  expect(tripWh(data, 60)).toBeUndefined();
});

it('keeps the lead visible from both cameras and the model inside its rendering budget', () => {
  const lead = ribbon();
  for (const wide of [true, false]) {
    const camera = view(wide);
    const projected = [-1, 1].map((side) =>
      new Vector3((side * lead.length) / 2, 0, 0)
        .applyAxisAngle(new Vector3(0, 0, 1), lead.angle)
        .applyQuaternion(lead.rotation)
        .add(lead.centre)
        .project(camera),
    );
    expect(projected[0]!.y - projected[1]!.y).toBeGreaterThan(0.15);
    expect(projected[1]!.y).toBeGreaterThan(-0.65);
  }
  const fleet = Object.entries(hatchback()).filter(
    ([name]) => !['post', 'screen', 'lead', 'glow'].includes(name),
  );
  const models = [garden(), grove()];
  const batches = models.flatMap((m) => Object.values(m)).filter((batch) => batch.length);
  const car = fleet.reduce(
    (sum, [, part]) => sum + (part.index?.count ?? part.getAttribute('position').count) / 3,
    0,
  );
  const scenery = models.reduce(
    (sum, m) =>
      sum +
      80 * m.trees.length +
      12 * (m.solid.length + m.lit.length) +
      2 * (m.pools.length + m.shade.length + m.glow.length),
    0,
  );
  expect(fleet.length + batches.length + 1).toBeLessThanOrEqual(60);
  expect(scenery + car + 2).toBeLessThanOrEqual(1200000);
});

it('draws each missed night as a ring, including on the narrow board', async () => {
  vi.stubGlobal('fetch', async () => Response.json(data));
  const stroke = vi.fn<() => void>();
  const fill = vi.fn<() => void>();
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation((kind: string) => {
    if (kind !== '2d') {
      return null;
    }
    return {
      setTransform() {},
      clearRect() {
        stroke.mockClear();
        fill.mockClear();
      },
      beginPath() {},
      arc() {},
      fill,
      stroke,
    } as unknown as CanvasRenderingContext2D;
  });
  const { container } = render(
    <Case
      next={{ title: 'Next', icon: 'chevronRight', open: () => {} }}
      item={cases[4]}
      record={() => {}}
      leave={() => {}}
    />,
  );
  await screen.findByText('10 kWh', { selector: '.nurse-battery strong' });
  const click = () => fireEvent.click(container.querySelector('.case-panel .game-entry')!);
  click();
  click();
  const canvas = container.querySelector<HTMLCanvasElement>('.night-board canvas')!;
  canvas.style.setProperty('--columns', '37');
  fireEvent.resize(window);
  expect(canvas.width).toBe(37 * 24);
  expect(canvas.height).toBe(10 * 24);
  expect(stroke).toHaveBeenCalledTimes(46);
  expect(fill).toHaveBeenCalledTimes(319);
});
