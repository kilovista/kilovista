// SPDX-FileCopyrightText: 2026 Kilovista contributors
// SPDX-License-Identifier: Apache-2.0

import { findCase, type ResidentCase } from './game/cases';
import { timerModes, type Estate, type Timer } from './world-preview';

function share(value: string | null, step: number) {
  const percent = Number(value);
  return percent >= 0 && percent <= 100 && percent % step === 0 ? percent / 100 : 0;
}

export type View = {
  caseId?: ResidentCase['id'] | undefined;
  block: boolean;
  estate: Estate | undefined;
  house: number | undefined;
  timers: Timer;
  nightShare: number;
  batteryShare: number;
};

export function readView(search = location.search): View {
  const params = new URLSearchParams(search);
  const estate =
    !search || params.has('case') || params.get('world') === 'district'
      ? undefined
      : params.get('estate') === 'B'
        ? 'B'
        : 'A';
  const [id, ...duplicates] = params.getAll('house');
  return {
    caseId: findCase(params.get('case'))?.id,
    block: !estate && params.get('level') === 'block',
    estate,
    house: estate && !duplicates.length && id && /^(0|[1-9]\d?)$/.test(id) ? Number(id) : undefined,
    timers:
      timerModes.find((mode) => mode === params.get('timers')?.toUpperCase()) ?? 'SYNCHRONISED',
    nightShare: share(params.get('night'), 5),
    batteryShare: share(params.get('battery'), 25),
  };
}

export function address(view: View) {
  const url = new URL(location.href);
  const params = url.searchParams;
  if (view.caseId) {
    return new URL('?case=' + view.caseId, url).href;
  }
  params.delete('case');
  params.set('world', view.estate ? 'estate' : 'district');
  for (const key of ['level', 'estate', 'house', 'night', 'timers', 'battery']) {
    params.delete(key);
  }
  if (view.block) {
    params.set('level', 'block');
  }
  if (view.estate === 'B') {
    params.set('estate', 'B');
  }
  if (view.estate && view.house !== undefined) {
    params.set('house', String(view.house));
  }
  if (view.nightShare) {
    params.set('night', String(Math.round(view.nightShare * 100)));
  }
  if (view.timers !== 'SYNCHRONISED') {
    params.set('timers', view.timers.toLowerCase());
  }
  if (view.batteryShare) {
    params.set('battery', String(view.batteryShare * 100));
  }
  return url.href;
}
