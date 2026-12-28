// SPDX-FileCopyrightText: 2026 Kilovista contributors
// SPDX-License-Identifier: Apache-2.0

import type { CampaignRules as Rules, CampaignPlan } from '../../api/client';
import type { Selection } from '../world-campaign';

const round = { start: '2026-11-07T12:00+01:00', cars: 0.9, pumps: 0.45, panels: 0.4, income: 8 };
export const rules: Rules = {
  version: '1',
  finale: {
    grant: 140,
    spreadFee: 8,
    prices: { TS: 120, WA: 60, WB: 60 },
    starLimits: [850, 950, 980],
    days: 1000,
    secondCarPercent: 15,
    squareKw: 100,
    squareStartHour: 16,
    squareEndHour: 20,
    homesPerEstate: 4,
  },
  seasons: [
    { ...round, season: 'AUTUMN' },
    { ...round, season: 'WINTER', panels: 0.65 },
    { ...round, season: 'SPRING', start: '2027-05-15T12:00+02:00' },
    { ...round, season: 'SUMMER', start: '2027-07-17T12:00+02:00' },
  ],
  spreadFee: 1,
  prices: { CA: 3, CB: 3, BA: 4, BB: 4, BS: 4, TA: 5, TB: 5, IA: 5, IB: 5 },
  reserve: 2,
  reverseLimit: 0.7,
  nightShares: [0.5, 1],
  draws: ['ordinary', 'cold-or-cloudy', 'sunny-long-trips'],
  stepMinutes: 15,
  timeZone: 'Europe/Warsaw',
};
const site = { readings: Array<number>(96).fill(0), peak: 0, step: 0, risk: 'SAFE' as const };
export const hardDay: CampaignPlan['hardDay'] = {
  charge: {},
  weather: 'cold-or-cloudy',
  risk: site.risk,
  step: 0,
  late: false,
  site: 'A',
  sites: { A: site, B: site, BLOCK: site, SUBSTATION: site },
};
export function answer({ season, owned, full, spread }: Selection): CampaignPlan {
  const forecast = owned.includes('BA') ? 0.6 : 0.9;
  const days = [forecast, 0.8, 1.2, 0.7].map((value) => {
    const trace = Array<number>(96).fill(value);
    return {
      sites: { A: trace, B: trace, SUBSTATION: trace, BLOCK: trace },
      worstSite: 'A' as const,
      worstStep: 40,
      worstRelativeLoading: value,
      carsReady: 3,
      carsTotal: 3,
      bill: { energy: 0, batteryEnergy: 0, network: 0, lostSolar: 0, total: 0 },
      charge: {},
      curtailedKwh: 0,
    };
  });
  return {
    season,
    owned,
    full,
    spread,
    fee: spread ? 1 : 0,
    days,
    hardDay: {
      ...hardDay,
      sites: { ...hardDay.sites, A: { ...site, peak: forecast, readings: days[0]!.sites.A } },
    },
    forecast,
    worstDraw: 1.2,
    reason: null,
    gridStar: false,
    carsStar: true,
    bill: 123,
  };
}
