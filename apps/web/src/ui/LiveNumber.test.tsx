// SPDX-FileCopyrightText: 2026 Kilovista contributors
// SPDX-License-Identifier: Apache-2.0

import { renderHook } from '@testing-library/react';
import { expect, it } from 'vitest';
import { i18n } from '../i18n';
import { useLiveNumbers } from './LiveNumber';

it.each(['en', 'pl'])('keeps the side of the limit and fixed precision in %s', async (language) => {
  await i18n.changeLanguage(language);
  const { result } = renderHook(useLiveNumbers);
  const { loading, load, power } = result.current;
  const local = (text: string) => (language === 'pl' ? text.replace('.', ',') : text);
  expect(result.current.percent(0.9999999999999992)).toBe('100%');
  expect(result.current.percent(1.0000000004)).toBe('100%');
  const samples = [0.06, 0.807, 0.9996, 1, 1.0004, -1.0004, -1.162];
  expect(samples.map(loading)).toEqual(
    ['6.0%', '80.7%', '<100.0%', '100.0%', '>100.0%', '<-100.0%', '-116.2%'].map(local),
  );
  expect(new Set(samples.map((value) => load(value, samples).props.size)).size).toBe(1);
  expect(power(124001, 'case', 124000).props.children).toBe(local('>124.0 kW'));
  expect(power(124000, 'case', 124000).props.children).toBe(local('124.0 kW'));
  expect(power(9999, 'lesson', 10000).props.children).toBe(local('<10.00 kW'));
  await i18n.changeLanguage('en');
});
