// SPDX-FileCopyrightText: 2026 Kilovista contributors
// SPDX-License-Identifier: Apache-2.0

import type { CampaignCharge } from '../api/client';
import { loadingTone } from './world-preview';
import type { Item } from './world-campaign';

export type SceneSeason = 'AUTUMN' | 'WINTER' | 'SPRING' | 'SUMMER';
export type WorldSite = 'A' | 'B' | 'BLOCK' | 'SUBSTATION';
export type WorldMood = Readonly<{
  season: SceneSeason;
  charge?: CampaignCharge;
  panels: number;
  equipment: readonly Item[];
  added: readonly Item[];
  summary?: boolean;
  extraHomes?: number;
  finaleResult?: boolean;
  hintSite?: WorldSite;
  changed?: WorldSite[];
  archive?: boolean;
  archiveSite?: WorldSite;
  win?: boolean;
  dominant?: boolean;
  alarm?: WorldSite;
  focus?: WorldSite;
}>;

export function forecastTone(signed: number) {
  if (signed >= 1.05 || signed < -1 - 4 * Number.EPSILON) {
    return 'overload';
  }
  return signed > 0.95 ? 'high' : 'normal';
}

// Routes start at the substation. Loading sets speed and colour independently of direction.
export function campaignCables(
  traces: readonly (readonly number[])[],
  step: number,
  gridLimits: boolean,
  forecast = false,
) {
  const values = traces.map((trace) => trace[step]!);
  return {
    power: Float32Array.from(values, (value) => value * 75000),
    tones: values.map((value) =>
      forecast && gridLimits ? forecastTone(value) : loadingTone(gridLimits ? Math.abs(value) : 0),
    ),
  };
}

export function arrowDirection(power: number, campaign: boolean) {
  // Free play suppresses meter noise below 50 W. Campaign readings are signed ratios.
  return campaign || Math.abs(power) > 50 ? Math.sign(power) : 0;
}
