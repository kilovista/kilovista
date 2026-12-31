// SPDX-FileCopyrightText: 2026 Kilovista contributors
// SPDX-License-Identifier: Apache-2.0

import type { CampaignItem, FinaleSummary, RivalPlan, RivalRequest } from '../../api/client';

export const seasons = ['AUTUMN', 'WINTER', 'SPRING', 'SUMMER'] as const;
const equipmentOrder: CampaignItem[] = ['CA', 'CB', 'BA', 'BB', 'BS', 'TA', 'TB', 'IA', 'IB'];
export const order: FinaleSummary['owned'] = [...equipmentOrder, 'TS', 'WA', 'WB'];

export function validItems(items: unknown, finale = false): items is string[] {
  const catalogue = finale ? order : equipmentOrder;
  return (
    Array.isArray(items) &&
    items.length <= catalogue.length &&
    new Set(items).size === items.length &&
    items.every((item: unknown) => catalogue.some((code) => code === item))
  );
}

function validPlan(p: RivalPlan, i: number, all: RivalPlan[]) {
  return (
    p &&
    ['half', 'full'].includes(p.night) &&
    ['sync', 'spread'].includes(p.timers) &&
    validItems(p.items, i === seasons.length) &&
    (i === 0 || all[i - 1]!.items.every((k) => p.items.includes(k))) &&
    !(p.items.includes('CA') && p.items.includes('CB') && p.timers === 'spread')
  );
}

export function validYearPlans(year: RivalRequest) {
  return (
    Array.isArray(year.seasons) &&
    year.seasons.length === seasons.length &&
    [...year.seasons, year.finale].every(validPlan)
  );
}
