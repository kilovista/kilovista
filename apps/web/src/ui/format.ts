// SPDX-FileCopyrightText: 2026 Kilovista contributors
// SPDX-License-Identifier: Apache-2.0

import { getPreferences } from '../i18n/preferences';

const periods = new Map<string, { am: string; pm: string }>();
function dayPeriod(hour: number) {
  const language =
    typeof document !== 'undefined' && document.documentElement.lang === 'pl' ? 'pl' : 'en';
  let names = periods.get(language);
  if (!names) {
    const format = new Intl.DateTimeFormat(language, {
      hour: 'numeric',
      hourCycle: 'h12',
      timeZone: 'UTC',
    });
    const period = (h: number) =>
      format.formatToParts(new Date(h * 3600000)).find((part) => part.type === 'dayPeriod')?.value;
    names = { am: period(0) ?? 'AM', pm: period(12) ?? 'PM' };
    periods.set(language, names);
  }
  return hour < 12 ? names.am : names.pm;
}

export function clock(step: number, short = false) {
  const minutes = (720 + Math.floor(step * 15)) % 1440;
  const hour = Math.floor(minutes / 60);
  const minute = String(minutes % 60).padStart(2, '0');
  if (getPreferences().clock === '24') {
    return String(hour).padStart(2, '0') + ':' + minute;
  }
  return (
    String(hour % 12 || 12) +
    (short && minute === '00' ? '' : ':' + minute) +
    '\u00a0' +
    dayPeriod(hour)
  );
}

export function range(start: number, end: number, compact = false) {
  const a = clock(start, true),
    b = clock(end, true);
  if (getPreferences().clock === '24') {
    return compact ? a.slice(0, 2) + '–' + b.slice(0, 2) : a + '–' + b;
  }
  // Word joiners keep both ends of a range together in translated prose.
  const suffix = a.indexOf('\u00a0');
  return (b.endsWith(a.slice(suffix)) ? a.slice(0, suffix) : a) + '\u2060–\u2060' + b;
}

export function schedule() {
  return {
    evening: range(20, 32),
    spreadHours: range(40, 56, true),
    frostStart: clock(20, true),
    frostEnd: clock(32, true),
    cheapStart: clock(40, true),
    ovenStart: clock(60, true),
    vanDeadline: clock(68, true),
  };
}

// At a rounded tie with the rating, keep the actual side of the limit visible.
export function relative(value: number, limit: number, format: (value: number) => string) {
  const text = format(value);
  const boundary = value < 0 ? -limit : limit;
  if (Math.abs(value - boundary) <= 1e-9 || text !== format(boundary)) {
    return text;
  }
  return (value < boundary ? '<' : '>') + text;
}

const priceCache = new Map<string, ReturnType<typeof priceFormats>>();
export function prices(locale: string, currency = getPreferences().currency) {
  const key = locale + currency;
  let formats = priceCache.get(key);
  if (!formats) {
    formats = priceFormats(locale, currency);
    priceCache.set(key, formats);
  }
  return formats;
}
function priceFormats(locale: string, currency: ReturnType<typeof getPreferences>['currency']) {
  function formatter(digits: number) {
    const intl = new Intl.NumberFormat(locale, {
      style: 'currency',
      currency,
      currencyDisplay: 'narrowSymbol',
      useGrouping: 'always',
      minimumFractionDigits: Math.min(2, digits),
      maximumFractionDigits: digits,
    });
    const format = (value: number) => intl.format(currency === 'PLN' ? value : value / 4);
    return (value: number, limit?: number) =>
      limit === undefined ? format(value) : relative(value, limit, format);
  }
  return { whole: formatter(0), cents: formatter(2), rate: formatter(currency === 'PLN' ? 2 : 3) };
}

export function measurements(locale: string) {
  const us = getPreferences().units === 'us';
  const unit = us ? ' °F' : ' °C';
  const decimal = new Intl.NumberFormat(locale, {
    minimumFractionDigits: 1,
    maximumFractionDigits: 1,
  });
  const compact = new Intl.NumberFormat(locale, { maximumFractionDigits: 1 });
  const absolute = (c: number) => (us ? c * 1.8 + 32 : c);
  const reading = (c: number) => decimal.format(absolute(c));
  return {
    temperature: (c: number, limit?: number) =>
      (limit === undefined ? reading(c) : relative(c, limit, reading)) + unit,
    comfort: (c: number) => compact.format(absolute(c)) + unit,
    difference: (c: number) => compact.format(us ? c * 1.8 : c) + unit,
    distance: (km: number) => compact.format(us ? km / 1.609344 : km) + (us ? ' mi' : ' km'),
  };
}

export function connection(watts: number) {
  return getPreferences().units === 'us'
    ? { current: Math.round(watts / 240) + ' A', voltage: '120/240 V' }
    : { current: '3 × ' + Math.round(watts / 690) + ' A', voltage: '230/400 V' };
}

export function supply(watts: number) {
  const { current, voltage } = connection(watts);
  return current + ' · ' + voltage;
}
