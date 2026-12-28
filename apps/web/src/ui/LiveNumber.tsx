// SPDX-FileCopyrightText: 2026 Kilovista contributors
// SPDX-License-Identifier: Apache-2.0

import { prices, relative } from './format';
import { usePreferences, type getPreferences } from '../i18n/preferences';
import { useTranslation } from 'react-i18next';

// The hidden sizing row is typeset in the same font, weight and locale as the reading.
export function LiveNumber({ size, children }: { size: string; children: string }) {
  return (
    <bdi className="live-number" data-size={size}>
      {children}
    </bdi>
  );
}

function fixed(locale: string, digits: number, options: Intl.NumberFormatOptions = {}) {
  const formatter = new Intl.NumberFormat(locale, {
    ...options,
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  });
  return (value: number) => formatter.format(value);
}

function numbers(locale: string, currency: ReturnType<typeof getPreferences>['currency']) {
  const ratio = fixed(locale, 1, { style: 'percent' });
  const whole = fixed(locale, 0, { style: 'percent' });
  const share = new Intl.NumberFormat(locale, { style: 'percent', maximumFractionDigits: 1 });
  const compact = (value: number) => share.format(value);
  function slot(series?: readonly number[]) {
    if (!series) {
      return '<' + ratio(8.888);
    }
    // At one decimal place, 99.95% needs a third digit. A shorter negative
    // reading fits its sign in a spare digit, as verified for the UI font.
    const wide = series.some((v) => Math.abs(v) >= 0.9995);
    const reverse = series.some((v) => v <= (wide ? -0.9995 : -0.09995));
    const bound = series.some(
      (v) => Math.abs(v) >= 0.9995 && Math.abs(v) <= 1.0005 && Math.abs(v) !== 1,
    );
    return (bound ? '<' : '') + ratio((reverse ? -1 : 1) * (wide ? 8.888 : 0.888));
  }
  const decimal = fixed(locale, 1);
  const precise = fixed(locale, 2);
  const price = prices(locale, currency).cents;
  // The slot must also fit a negative reading in the widest currency.
  const costSize = prices(locale, 'PLN').cents(-888);
  const loading = (value: number) => relative(value, 1, ratio);
  function powerText(watts: number, limitW?: number, format = decimal) {
    const value = watts / 1000;
    return (limitW ? relative(value, limitW / 1000, format) : format(value)) + ' kW';
  }
  return {
    powerText,
    whole: (value: number) => relative(value, 1, whole),
    percent: (value: number) => relative(value, 1, compact),
    decimal,
    loading,
    load: (value: number, series?: readonly number[]) => (
      <LiveNumber size={slot(series)}>{loading(value)}</LiveNumber>
    ),
    power: (
      watts: number,
      range: 'house' | 'block' | 'grid' | 'signed' | 'case' | 'lesson' = 'grid',
      limitW?: number,
    ) => {
      const format = range === 'lesson' ? precise : decimal;
      const size = { house: 88, block: 88, grid: 888, signed: -888, case: 888, lesson: 88 }[range];
      return (
        <LiveNumber size={(limitW ? '<' : '') + format(size) + ' kW'}>
          {powerText(watts, limitW, format)}
        </LiveNumber>
      );
    },
    energy: (wh: number) => <LiveNumber size={precise(88)}>{precise(wh / 1000)}</LiveNumber>,
    cost: (value: number) => <LiveNumber size={costSize}>{price(value)}</LiveNumber>,
  };
}
const cache = new Map<string, ReturnType<typeof numbers>>();
export function useLiveNumbers() {
  const { i18n } = useTranslation();
  const { currency } = usePreferences();
  const key = i18n.language + currency;
  let result = cache.get(key);
  if (!result) {
    result = numbers(i18n.language, currency);
    cache.set(key, result);
  }
  return result;
}
