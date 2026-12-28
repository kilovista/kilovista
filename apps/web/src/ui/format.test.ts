// SPDX-FileCopyrightText: 2026 Kilovista contributors
// SPDX-License-Identifier: Apache-2.0

import { expect, test } from 'vitest';
import { defaults, choose } from '../i18n/preferences';
import { clock, range, measurements, prices, supply } from './format';

test.each([
  ['Europe/Warsaw', 'en-US', 'PLN', '24', 'metric'],
  ['Poland', 'en-US', 'PLN', '24', 'metric'],
  ['America/New_York', 'en-US', 'USD', '12', 'us'],
  ['America/Indianapolis', 'pl', 'USD', '24', 'us'],
  ['US/Eastern', 'en-US', 'USD', '12', 'us'],
  ['Europe/London', 'en-US', 'EUR', '24', 'metric'],
  ['Asia/Tokyo', 'en-US', 'EUR', '12', 'metric'],
  ['Pacific/Honolulu', 'en-US', 'USD', '12', 'us'],
  ['UTC', 'en-US', 'USD', '12', 'us'],
  ['Etc/GMT', 'en-PL', 'PLN', '24', 'metric'],
  [undefined, 'pl', 'PLN', '24', 'metric'],
  [undefined, '?', 'EUR', '24', 'metric'],
] as const)('defaults in %s with %s', (zone, language, currency, clock, units) => {
  expect(defaults(zone, [language, 'pl'])).toEqual({ currency, clock, units });
});

test.each([
  ['en', 'PLN', 'zł 0.76', 'zł 0.75', 'zł 4', 'zł 4.00'],
  ['en', 'USD', '$0.191', '$0.188', '$1', '$1.00'],
  ['en', 'EUR', '€0.191', '€0.188', '€1', '€1.00'],
  ['pl', 'PLN', '0,76 zł', '0,75 zł', '4 zł', '4,00 zł'],
  ['pl', 'USD', '0,191 $', '0,188 $', '1 $', '1,00 $'],
  ['pl', 'EUR', '0,191 €', '0,188 €', '1 €', '1,00 €'],
] as const)('prices and near misses in %s %s', (lang, currency, miss, limit, whole, cents) => {
  const money = prices(lang, currency);
  expect(money.rate(0.764, 0.75)).toBe(miss);
  expect(money.rate(0.75)).toBe(limit);
  expect(money.rate(0.7501, 0.75)).toBe('>' + limit);
  expect(money.whole(4)).toBe(whole);
  expect(money.whole(3.99, 4)).toBe('<' + whole);
  expect(money.cents(4)).toBe(cents);
});

test('formats simulation steps across midnight', () => {
  choose('clock', '24');
  expect([clock(40), clock(40, true), range(20, 32), range(40, 56, true)]).toEqual([
    '22:00',
    '22:00',
    '17:00–20:00',
    '22–02',
  ]);
  choose('clock', '12');
  expect([clock(40), clock(40, true), range(20, 32), range(40, 56, true)]).toEqual([
    '10:00\u00a0PM',
    '10\u00a0PM',
    '5\u2060–\u20608\u00a0PM',
    '10\u00a0PM\u2060–\u20602\u00a0AM',
  ]);
  expect([clock(0), clock(49)]).toEqual(['12:00\u00a0PM', '12:15\u00a0AM']);
});

test.each([
  ['en', '.'],
  ['pl', ','],
])('absolute and relative measurements in %s', (lang, separator) => {
  choose('units', 'metric');
  const metric = measurements(lang);
  expect(metric.temperature(20)).toBe('20' + separator + '0 °C');
  expect(metric.difference(2)).toBe('2 °C');
  expect(metric.distance(10)).toBe('10 km');
  expect(supply(10000)).toBe('3 × 14 A · 230/400 V');
  choose('units', 'us');
  const us = measurements(lang);
  expect(us.temperature(20)).toBe('68' + separator + '0 °F');
  expect(us.difference(2)).toBe('3' + separator + '6 °F');
  expect(us.distance(10)).toBe('6' + separator + '2 mi');
  expect(supply(10000)).toBe('42 A · 120/240 V');
});

test('omits redundant thousandths in rates', () => {
  expect(prices('en', 'USD').rate(0.6)).toBe('$0.15');
  expect(prices('en', 'EUR').rate(1.2)).toBe('€0.30');
});
