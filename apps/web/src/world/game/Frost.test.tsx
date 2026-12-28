// SPDX-FileCopyrightText: 2026 Kilovista contributors
// SPDX-License-Identifier: Apache-2.0

import { fireEvent, render, screen, renderHook, act } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { i18n } from '../../i18n';
import type { CaseChoice, CaseReplay } from '../../api/client';
import { cases } from './cases';
import { checkTip } from './case-hint.test-support';
import Case from './Case';
import { nextCase, type Entry } from './CaseParts';
import { useBest } from './use-best';
import { winter } from './frost-model';

const tips = [
  ['pump'],
  ['below', '600 W'],
  ['warm'],
  ['warm'],
  ['warm'],
  ['below', '600 W'],
  ['below', '600 W'],
  ['below', '400 W'],
  ['more', '1 °C'],
  ['more', '1 °C'],
  ['below', '400 W'],
  ['below', '400 W'],
  ['below', '400 W'],
  null,
  ['on'],
  ['less', '3 °C'],
  ['less', '3 °C'],
  ['less', '3 °C'],
  ['less', '3 °C'],
  ['less', '3 °C'],
] as const;

// GET /api/v1/cases/before-the-frost. Keep just the three
// scores, failed keys and decisive steps here, in degree / pump order.
const samples = [
  [19.5, 2456.706, 20.708, 'overload'],
  [19.401, 2345.262, 20.733, 'overload'],
  [18.59, 2145.262, 20.779, 'cold overload'],
  [17.981, 1995.262, 20.813, 'cold'],
  [16.967, 1745.262, 20.863, 'cold'],
  [19.5, 2262.333, 21.07, 'overload'],
  [19.5, 2262.333, 21.07, 'overload'],
  [19.281, 2145.262, 21.07, 'overload'],
  [18.679, 1995.262, 21.07, 'cold'],
  [17.665, 1745.262, 21.07, 'cold'],
  [19.5, 2067.96, 22.14, 'overload'],
  [19.5, 2067.96, 22.14, 'overload'],
  [19.5, 2067.96, 22.14, 'overload'],
  [19.309, 1995.262, 22.14, ''],
  [18.362, 1745.262, 22.14, 'cold'],
  [19.5, 1846.124, 23.21, 'hot'],
  [19.5, 1846.124, 23.21, 'hot'],
  [19.5, 1846.124, 23.21, 'hot'],
  [19.5, 1846.124, 23.21, 'hot'],
  [19.06, 1745.262, 23.21, 'hot'],
] as const;
// Full replay rows for the default and +2 °C with the pump off.
const full = {
  airC100: [
    [2000, 2000, 2000, 2000, 2000, 2000, 2000, 2000],
    [2000, 2000, 2000, 2000, 2000, 2000, 2000, 2000],
    [2000, 2000, 2000, 2000, 2000, 2000, 2000, 2000],
    [2000, 2000, 2000, 2000, 2000, 2000, 2000, 2000],
    [2000, 2000, 2000, 2000, 2000, 2000, 2000, 2000],
    [1950, 1950, 1950, 1950, 1950, 1950, 1950, 1950],
    [1950, 1950, 1950, 1950, 1950, 1950, 1950, 1950],
    [1950, 1950, 1950, 1950, 1950, 1950, 1950, 1950],
    [1950, 1950, 1950, 1950, 2003, 2003, 2003, 2002],
    [2002, 2002, 2002, 2002, 2002, 2002, 2001, 2001],
    [2001, 2001, 2001, 2001, 2001, 2001, 2001, 2001],
    [2001, 2001, 2001, 2001, 2000, 2000, 2000, 2071],
  ].flat(),
  loadW: [
    [1203, 1224, 1189, 1155, 1122, 1089, 1056, 1025],
    [994, 963, 934, 904, 876, 945, 1042, 1140],
    [1239, 1338, 1438, 1539, 1822, 1925, 2030, 2135],
    [2242, 2349, 2457, 2372, 2289, 2206, 2124, 2043],
    [1962, 1882, 1803, 1724, 1646, 1568, 1490, 1413],
    [876, 901, 926, 949, 972, 994, 1015, 1035],
    [1055, 1073, 1090, 1107, 1122, 1135, 1148, 1159],
    [1169, 1178, 1185, 1191, 1195, 1198, 1199, 1199],
    [1198, 1196, 1192, 1187, 1416, 1391, 1367, 1402],
    [1437, 1473, 1509, 1546, 1583, 1620, 1658, 1579],
    [1499, 1421, 1343, 1265, 1188, 1112, 1065, 1077],
    [1090, 1104, 1119, 1134, 1150, 1166, 1184, 1447],
  ].flat(),
  pumpW: [
    [499, 492, 485, 479, 474, 469, 465, 461],
    [459, 456, 455, 454, 453, 454, 455, 456],
    [459, 461, 465, 469, 655, 663, 671, 680],
    [689, 700, 711, 724, 737, 750, 765, 780],
    [796, 813, 830, 847, 865, 884, 903, 922],
    [482, 507, 531, 555, 578, 599, 621, 641],
    [660, 679, 696, 712, 727, 741, 754, 765],
    [775, 783, 790, 796, 800, 803, 805, 805],
    [804, 801, 797, 793, 1021, 997, 972, 948],
    [925, 901, 878, 856, 834, 812, 791, 770],
    [750, 731, 712, 694, 676, 659, 642, 627],
    [612, 597, 583, 571, 558, 547, 536, 771],
  ].flat(),
  wallC100: [
    [2000, 2000, 2000, 2000, 2000, 2000, 2000, 2000],
    [2000, 2000, 2000, 2000, 2000, 2000, 2000, 2000],
    [2000, 2000, 2000, 2000, 2000, 2000, 2000, 2000],
    [2000, 2000, 2000, 2000, 2000, 2000, 2000, 2000],
    [2000, 2000, 2000, 2000, 2000, 2000, 2000, 2000],
    [1997, 1993, 1990, 1987, 1985, 1982, 1980, 1978],
    [1976, 1974, 1973, 1971, 1969, 1968, 1967, 1966],
    [1965, 1964, 1963, 1962, 1961, 1960, 1959, 1959],
    [1958, 1958, 1957, 1957, 1960, 1963, 1966, 1968],
    [1971, 1973, 1975, 1977, 1978, 1980, 1982, 1983],
    [1984, 1985, 1986, 1987, 1988, 1989, 1990, 1991],
    [1992, 1992, 1993, 1993, 1994, 1994, 1995, 2000],
  ].flat(),
};
const off = {
  airC100: [
    [2214, 2213, 2212, 2211, 2210, 2209, 2209, 2208],
    [2208, 2207, 2206, 2206, 2206, 2205, 2205, 2204],
    [2204, 2204, 2203, 2203, 1980, 1967, 1955, 1942],
    [1929, 1916, 1903, 1890, 1877, 1863, 1850, 1836],
    [2000, 2000, 2000, 2000, 2000, 2000, 2000, 2000],
    [1950, 1950, 1950, 1950, 1950, 1950, 1950, 1950],
    [1950, 1950, 1950, 1950, 1950, 1950, 1950, 1950],
    [1950, 1950, 1950, 1950, 1950, 1950, 1950, 1950],
    [1950, 1950, 1950, 1950, 2003, 2003, 2003, 2002],
    [2002, 2002, 2002, 2002, 2002, 2001, 2001, 2001],
    [2001, 2001, 2001, 2001, 2001, 2001, 2001, 2001],
    [2001, 2001, 2001, 2001, 2000, 2000, 2000, 2070],
  ].flat(),
  loadW: [
    [1944, 1909, 1823, 1742, 1665, 1593, 1525, 1460],
    [1399, 1341, 1286, 1233, 1183, 1233, 1312, 1394],
    [1477, 1563, 1650, 1739, 1166, 1263, 1359, 1456],
    [1552, 1649, 1745, 1649, 1552, 1456, 1359, 1263],
    [1935, 1857, 1779, 1701, 1624, 1548, 1471, 1395],
    [862, 888, 913, 937, 961, 984, 1005, 1026],
    [1046, 1065, 1083, 1100, 1115, 1129, 1142, 1154],
    [1164, 1173, 1181, 1187, 1191, 1194, 1196, 1196],
    [1195, 1193, 1190, 1185, 1414, 1389, 1365, 1400],
    [1436, 1472, 1508, 1545, 1582, 1619, 1657, 1578],
    [1499, 1420, 1342, 1265, 1188, 1112, 1064, 1077],
    [1090, 1104, 1118, 1134, 1149, 1166, 1183, 1444],
  ].flat(),
  pumpW: [
    [1240, 1177, 1119, 1066, 1017, 973, 933, 897],
    [864, 834, 807, 782, 761, 742, 725, 710],
    [697, 686, 677, 669, 0, 0, 0, 0],
    [0, 0, 0, 0, 0, 0, 0, 0],
    [769, 787, 805, 825, 844, 864, 884, 904],
    [468, 494, 519, 543, 567, 589, 611, 632],
    [652, 671, 688, 705, 721, 735, 748, 759],
    [770, 779, 786, 792, 797, 800, 802, 802],
    [801, 799, 795, 790, 1019, 995, 970, 947],
    [923, 900, 877, 855, 833, 811, 790, 770],
    [750, 730, 711, 693, 675, 658, 642, 626],
    [611, 597, 583, 570, 558, 546, 536, 768],
  ].flat(),
  wallC100: [
    [2015, 2029, 2042, 2053, 2064, 2075, 2084, 2093],
    [2101, 2108, 2115, 2121, 2127, 2133, 2138, 2142],
    [2147, 2151, 2154, 2158, 2145, 2133, 2120, 2108],
    [2095, 2083, 2070, 2058, 2045, 2032, 2020, 2007],
    [2006, 2006, 2005, 2005, 2005, 2004, 2004, 2004],
    [2000, 1997, 1993, 1990, 1987, 1985, 1982, 1980],
    [1978, 1976, 1974, 1973, 1971, 1969, 1968, 1967],
    [1966, 1965, 1964, 1963, 1962, 1961, 1960, 1959],
    [1959, 1958, 1958, 1957, 1960, 1963, 1966, 1969],
    [1971, 1973, 1975, 1977, 1979, 1980, 1982, 1983],
    [1984, 1986, 1987, 1988, 1989, 1989, 1990, 1991],
    [1992, 1992, 1993, 1993, 1994, 1994, 1995, 2000],
  ].flat(),
};
// Other plans only need the samples visited by the score and retry test.
// Each row includes the plan, first interval and decisive interval.
const readings = [
  [26, 2000, 2000, 2000, 2000, 2000, 2000, 1203, 1822, 2457, 499, 655, 711],
  [26, 2000, 2000, 1969, 2000, 2000, 1992, 1203, 1766, 2345, 499, 600, 600],
  [32, 2000, 2000, 1859, 2000, 2000, 1938, 1203, 1566, 2232, 499, 400, 400],
  [32, 2000, 2000, 1798, 2000, 2000, 1908, 1203, 1416, 2362, 499, 250, 250],
  [32, 2000, 2000, 1697, 2000, 2000, 1858, 1203, 1166, 2580, 499, 0, 0],
  [26, 2107, 2102, 2000, 2007, 2079, 2051, 1574, 1533, 2262, 870, 367, 517],
  [26, 2107, 2102, 2000, 2007, 2079, 2051, 1574, 1533, 2262, 870, 367, 517],
  [26, 2107, 2102, 1975, 2007, 2079, 2047, 1574, 1533, 2145, 870, 367, 400],
  [32, 2107, 2102, 1868, 2007, 2079, 1982, 1574, 1416, 2039, 870, 250, 250],
  [32, 2107, 2102, 1766, 2007, 2079, 1932, 1574, 1166, 2256, 870, 0, 0],
  [26, 2214, 2203, 2000, 2015, 2158, 2102, 1944, 1245, 2068, 1240, 79, 323],
  [26, 2214, 2203, 2000, 2015, 2158, 2102, 1944, 1245, 2068, 1240, 79, 323],
  [26, 2214, 2203, 2000, 2015, 2158, 2102, 1944, 1245, 2068, 1240, 79, 323],
  [96, 2214, 2203, 2065, 2015, 2158, 2000, 1944, 1245, 1425, 1240, 79, 749],
  [32, 2214, 2203, 1836, 2015, 2158, 2007, 1944, 1166, 1935, 1240, 0, 0],
  [1, 2321, 2305, 2321, 2022, 2237, 2022, 2315, 1166, 2251, 1611, 0, 1611],
  [1, 2321, 2305, 2321, 2022, 2237, 2022, 2315, 1166, 2251, 1611, 0, 1611],
  [1, 2321, 2305, 2321, 2022, 2237, 2022, 2315, 1166, 2251, 1611, 0, 1611],
  [1, 2321, 2305, 2321, 2022, 2237, 2022, 2315, 1166, 2251, 1611, 0, 1611],
  [1, 2321, 2305, 2321, 2022, 2237, 2022, 2315, 1166, 2251, 1611, 0, 1611],
] as const;
function series(i: number) {
  if (i === 0) {
    return full;
  }
  if (i === 14) {
    return off;
  }
  const [step, ...values] = readings[i]!;
  function row(offset: number, plan: number, end: number) {
    const result: number[] = [values[offset]!];
    result[plan] = values[offset + 1]!;
    result[end] = values[offset + 2]!;
    return result;
  }
  return {
    airC100: row(0, 19, step - 1),
    wallC100: row(3, 19, step - 1),
    loadW: row(6, 20, Math.min(step, 95)),
    pumpW: row(9, 20, step === 26 ? step : step - 1),
  };
}
const choices = samples.map(([low, peak, high, missed], i): CaseChoice => ({
  positions: [Math.floor(i / 5), i % 5],
  series: series(i),
  details: {},
  year: '',
  scores: [low, peak, high].map((value, j) => {
    const key = ['cold', 'overload', 'hot'][j]!;
    const earned = !missed.includes(key);
    const step = [32, 26, 1][j]!;
    return { value, earned, cause: earned ? null : { key, step, subject: 0, amount: value } };
  }),
}));
const data: CaseReplay = {
  id: 'before-the-frost',
  startStep: 0,
  endStep: 96,
  stepMinutes: 15,
  settings: [
    { key: 'degrees', values: [0, 1, 2, 3] },
    { key: 'limit', values: ['FULL', 'LIGHT', 'HALF', 'DEEP', 'OFF'] },
  ],
  goals: [
    { key: 'lowC', limit: 19, comparison: '>=' },
    { key: 'peakW', limit: 2025, comparison: '<' },
    { key: 'highC', limit: 22.5, comparison: '<=' },
  ],
  choices,
  facts: {},
};
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});
it.each(['en', 'pl'])(
  'formats every frost choice and keeps the selected plan in %s',
  async (lang) => {
    await i18n.changeLanguage(lang);
    vi.stubGlobal('fetch', async () => Response.json(data));
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null);
    const record = vi.fn<(score: number) => void>();
    const { container } = render(
      <Case
        next={{ title: 'Next', icon: 'chevronRight', open: () => {} }}
        item={cases[1]}
        record={record}
        leave={() => {}}
      />,
    );
    const primary = () => fireEvent.click(container.querySelector('.case-panel .game-entry')!);
    await screen.findByText(lang === 'en' ? 'Run the day' : 'Zacznij dobę');
    await screen.findByText(/^(Frost|Mróz) · 17:00$/);
    const decimal = (n: number, digits = 1) =>
      n.toFixed(digits).replace('.', lang === 'en' ? '.' : ',');
    // Finish on the winning plan, where there is no retry.
    for (const i of [...samples.keys()].filter((n) => n !== 13).concat(13)) {
      const [low, peak, high, lost] = samples[i]!;
      const radios = screen.getAllByRole('radio');
      const [a, b] = choices[i]!.positions;
      fireEvent.click(radios[a!]!);
      fireEvent.click(radios[4 + b!]!);
      expect(container).not.toHaveTextContent('NaN');
      primary();
      expect(container).not.toHaveTextContent('NaN');
      primary();
      expect(container).not.toHaveTextContent('NaN');
      checkTip(container, tips[i]!);
      const goals = container.querySelectorAll('.outcome-value');
      expect(goals[0]).toHaveTextContent(decimal(low));
      expect(goals[1]).toHaveTextContent(decimal(high));
      expect(goals[2]).toHaveTextContent(decimal(peak / 1000, 2));
      const why = container.querySelector('.outcome-cause,.outcome-why');
      const heading = screen.getByRole('heading', { level: 2 });
      expect(heading).toHaveFocus();
      expect(record).toHaveBeenLastCalledWith(choices[i]!.scores.filter((s) => s.earned).length);
      if (!lost) {
        break;
      }
      const [time, value] = lost.startsWith('cold')
        ? ['20:00', decimal(low)]
        : lost === 'hot'
          ? ['12:15', decimal(high)]
          : ['18:30', decimal(peak / 1000, 2)];
      expect(heading).toHaveTextContent(lang === 'en' ? 'Not this time' : 'Nie udało się');
      expect(why).toHaveTextContent(time!);
      expect(why?.parentElement).toHaveTextContent(value!);
      expect(container.querySelectorAll('.outcome-row[data-state=no]')).toHaveLength(
        lost.split(' ').length,
      );
      expect(container.querySelectorAll('.outcome-cause')).toHaveLength(1);
      primary();
      const again = screen.getAllByRole('radio');
      expect(again[a!]!).toBeChecked();
      expect(again[4 + b!]!).toBeChecked();
    }
    expect(container.querySelector('.outcome-cause,.outcome-why')).toHaveTextContent(
      lang === 'en' ? 'The walls gave back' : 'Ściany oddały',
    );
    expect(container.querySelectorAll('.case-panel button')).toHaveLength(3);
  },
);
it('suggests the first unfinished case and tracks separate bests without storage', () => {
  vi.stubGlobal('localStorage', undefined);
  const hook = renderHook((id: string) => useBest(id), { initialProps: 'before-the-frost' });
  act(() => hook.result.current.record(3));
  hook.rerender('eight-cars');
  act(() => hook.result.current.record(2));
  expect(hook.result.current.bestFor('before-the-frost')).toBe(3);
  expect(hook.result.current.best).toBe(2);
  const entries = Array.from({ length: 6 }, (_, i): Entry => ({
    title: String(i),
    site: String(i),
    stars: i < 2 ? 3 : -1,
    icon: 'plug',
    open: () => {},
  }));
  expect(nextCase(entries)).toBe(entries[2]);
  expect(nextCase(entries, '2')).toBe(entries[3]);
  expect(nextCase(entries.map((e) => ({ ...e, stars: 3 })))).toBeUndefined();
});
it('retains the same batches for warm, cold and frosted samples', () => {
  const day = winter(0, 2000, 0),
    dusk = winter(20, 2158, 250),
    night = winter(32, 2007, 796);
  expect(day.m.trees).not.toEqual(night.m.trees);
  expect(dusk.m.solid).not.toEqual(night.m.solid);
  const counts = (sample: typeof day) => Object.values(sample.m).map((batch) => batch.length);
  expect(counts(day)).toEqual(counts(night));
  expect(counts(dusk)).toEqual(counts(night));
});

it.each([
  [0, '20.0', '20.0', '20.0', '20.0', '2.24', '20.0', '2.46'],
  [14, '22.0', '21.6', '19.4', '21.1', '1.55', '18.4', '1.75'],
] as const)(
  'shows recorded readings through a full replay %i',
  async (i, air, wall, evening, stored, load, last, peak) => {
    await i18n.changeLanguage('en');
    vi.stubGlobal('fetch', async () => Response.json(data));
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null);
    const { container } = render(
      <Case
        next={{ title: 'Next', icon: 'chevronRight', open: () => {} }}
        item={cases[1]}
        record={() => {}}
        leave={() => {}}
      />,
    );
    const run = await screen.findByText('Run the day');
    await screen.findByText('Frost · 17:00');
    const radios = screen.getAllByRole('radio');
    fireEvent.click(radios[Math.floor(i / 5)]!);
    fireEvent.click(radios[4 + (i % 5)]!);
    const check = (selector: string, value: string) => {
      expect(container).not.toHaveTextContent('NaN');
      expect(container.querySelector(selector)).toHaveTextContent(value);
    };
    check('.air', air);
    check('.walls', wall);
    vi.useFakeTimers();
    fireEvent.click(run);
    await act(async () => vi.advanceTimersByTimeAsync(5000));
    check('.air', evening);
    check('.walls', stored);
    check('[data-watts]', load);
    await act(async () => vi.advanceTimersByTimeAsync(15200));
    check('.air', last);
    check('.outcome', peak + (peak === '1.75' ? ' kW · 17:00–20:00' : ' / 2.03 kW'));
    fireEvent.click(screen.getByText('Change the settings'));
    check('.air', air);
    check('.walls', wall);
  },
);
