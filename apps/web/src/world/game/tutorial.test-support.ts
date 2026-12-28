// SPDX-FileCopyrightText: 2026 Kilovista contributors
// SPDX-License-Identifier: Apache-2.0

import type { CampaignTutorial } from '../../api/client';
// Tutorial contract, with short synthetic readings for presentation tests.
export const outcomes = [
  'later',
  'over',
  'over',
  'over',
  'over',
  'held',
  'held',
  'held',
  'earlier',
  'short',
  'short',
] as const;
export const data: CampaignTutorial = {
  start: '2026-11-07T12:00+01:00',
  timeZone: 'Europe/Warsaw',
  houseIndex: 22,
  arrivalStep: 28,
  departureStep: 76,
  stepMinutes: 15,
  limitW: 10000,
  needWh: 20000,
  arrivalWh: 10000,
  nightStartStep: 40,
  dayStartStep: 72,
  nightPerKwh: 0.6,
  dayPerKwh: 1.2,
  heaterStartStep: 40,
  heaterEndStep: 48,
  heaterW: 3000,
  choices: outcomes.map((why, index) => ({
    startStep: 28 + 4 * index,
    limitStar: why !== 'over',
    carStar: why !== 'short',
    billStar: why === 'held' || index === 3 || index === 4,
    departureWh: why === 'short' ? 29440 : 30000,
    bill: 35 + index,
    peakW: 10000,
    peakStep: 40,
    carW: [],
    carEnergyWh: [],
    houseW: Array<number>(96).fill(1000),
  })),
};
