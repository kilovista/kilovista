// SPDX-FileCopyrightText: 2026 Kilovista contributors
// SPDX-License-Identifier: Apache-2.0

import { useSyncExternalStore } from 'react';

export const choices = {
  currency: ['EUR', 'USD', 'PLN'],
  clock: ['24', '12'],
  units: ['metric', 'us'],
} as const;
type Preferences = { readonly [K in keyof typeof choices]: (typeof choices)[K][number] };

const usZones = new Set([
  ...[
    'Adak',
    'Anchorage',
    'Atka',
    'Boise',
    'Chicago',
    'Denver',
    'Detroit',
    'Fort_Wayne',
    'Indianapolis',
    'Indiana/Indianapolis',
    'Indiana/Knox',
    'Indiana/Marengo',
    'Indiana/Petersburg',
    'Indiana/Tell_City',
    'Indiana/Vevay',
    'Indiana/Vincennes',
    'Indiana/Winamac',
    'Juneau',
    'Kentucky/Louisville',
    'Kentucky/Monticello',
    'Knox_IN',
    'Los_Angeles',
    'Louisville',
    'Menominee',
    'Metlakatla',
    'New_York',
    'Nome',
    'North_Dakota/Beulah',
    'North_Dakota/Center',
    'North_Dakota/New_Salem',
    'Phoenix',
    'Shiprock',
    'Sitka',
    'Yakutat',
  ].map((zone) => 'America/' + zone),
  ...[
    'Alaska',
    'Aleutian',
    'Arizona',
    'Central',
    'East-Indiana',
    'Eastern',
    'Hawaii',
    'Indiana-Starke',
    'Michigan',
    'Mountain',
    'Pacific',
    'Samoa',
  ].map((zone) => 'US/' + zone),
  'Pacific/Honolulu',
  'Pacific/Johnston',
  'Pacific/Pago_Pago',
  'Pacific/Guam',
  'Pacific/Saipan',
  'Pacific/Midway',
  'Pacific/Samoa',
  'US/Pacific-New',
  'America/Puerto_Rico',
  'America/St_Thomas',
  'Navajo',
  'HST',
  'MST',
  'EST',
  'EST5EDT',
  'CST6CDT',
  'MST7MDT',
  'PST8PDT',
]);

function region(zone: string | undefined, language: string | undefined) {
  if (zone === 'Europe/Warsaw' || zone === 'Poland') {
    return 'PL';
  }
  if (zone && zone !== 'UTC' && zone !== 'GMT' && !zone.startsWith('Etc/')) {
    return usZones.has(zone) ? 'US' : undefined;
  }
  return languageRegion(language);
}

function languageRegion(language: string | undefined) {
  try {
    const locale = new Intl.Locale(language ?? '');
    return locale.region ?? (locale.language === 'pl' ? 'PL' : undefined);
  } catch {
    return undefined;
  }
}

function hourCycle(language: string | undefined) {
  if (!language) {
    return '24';
  }
  try {
    const cycle = new Intl.DateTimeFormat(language, { hour: 'numeric' }).resolvedOptions()
      .hourCycle;
    return cycle === 'h11' || cycle === 'h12' ? '12' : '24';
  } catch {
    return '24';
  }
}

export function defaults(zone: string | undefined, languages: readonly string[] = []): Preferences {
  const country = region(zone, languages[0]);
  return {
    currency: country === 'US' ? 'USD' : country === 'PL' ? 'PLN' : 'EUR',
    units: country === 'US' ? 'us' : 'metric',
    clock: zone?.startsWith('Europe/') || zone === 'Poland' ? '24' : hourCycle(languages[0]),
  };
}

function browserZone() {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone;
  } catch {
    return undefined;
  }
}

function saved<T extends string>(key: string, options: readonly T[], fallback: T) {
  try {
    const value = localStorage.getItem('kilovista.' + key);
    return options.find((v) => v === value) ?? fallback;
  } catch {
    return fallback;
  }
}

const initial = defaults(browserZone(), globalThis.navigator?.languages);
let current: Preferences = {
  currency: saved('currency', choices.currency, initial.currency),
  clock: saved('clock', choices.clock, initial.clock),
  units: saved('units', choices.units, initial.units),
};
const listeners = new Set<() => void>();
export function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}
export function getPreferences() {
  return current;
}
export function usePreferences() {
  return useSyncExternalStore(subscribe, getPreferences);
}
export function choose<K extends keyof Preferences>(key: K, value: Preferences[K]) {
  current = { ...current, [key]: value };
  try {
    localStorage.setItem('kilovista.' + key, value);
  } catch {
    // Keep the page choice even if storage is blocked.
  }
  for (const listener of listeners) {
    listener();
  }
}
