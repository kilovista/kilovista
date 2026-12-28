// SPDX-FileCopyrightText: 2026 Kilovista contributors
// SPDX-License-Identifier: Apache-2.0

import district from './data/world-district.json';
import preview from './data/world-preview.json';

export type WorldHouse = Readonly<{
  id: number;
  feeder: number;
  x: number;
  y: number;
  hasCar: boolean;
  hasPv: boolean;
}>;

type WorldPeak = Readonly<{ step: number; ratio: number }>;

type WorldCar = Readonly<{
  houseId: number;
  arrival: string;
  departure: string;
  needWh: number;
  shortWh: number;
  ready: boolean;
  chargingW: readonly number[];
}>;

type RunData = Readonly<{
  batteryShare?: number;
  eveningPeak: WorldPeak;
  nightPeak: WorldPeak;
  demandW: readonly number[];
  transformerW: readonly number[];
  transformerRatio: readonly number[];
  feederRatios: readonly (readonly number[])[];
  houseNetW: readonly (readonly number[])[];
  cars: readonly WorldCar[];
  houseCost: readonly number[];
}>;

export const { timeZone, stepMinutes } = preview;

type Profiles = Readonly<{
  houses: readonly WorldHouse[];
  houseBaseW: readonly (readonly number[])[];
  housePvW: readonly (readonly number[])[];
}>;
export type WorldRun = RunData & Profiles & { solarW: readonly number[] };
export const timerModes = ['SYNCHRONISED', 'STAGGERED', 'COORDINATED'] as const;
export type Timer = (typeof timerModes)[number];
export type Scenario = { nightShare: number; timers: Timer; batteryShare: number };
export type Estate = 'A' | 'B';
type BlockStep = {
  heatPumpW: number;
  pvW: number;
  chargingW: number;
  connectionW: number;
  connectionRatio: number;
  floorGroupsW: readonly number[];
};
export type District = {
  forecast?: boolean;
  campaignFlow?: readonly (readonly number[])[];
  block: readonly BlockStep[];
  blockReady: boolean;
  A: WorldRun;
  B: WorldRun;
  eveningPeak: WorldPeak;
  nightPeak: WorldPeak;
  substationRatio: readonly number[];
  blockRatio: readonly number[];
  floorGroupsW: readonly (readonly number[])[];
  carsReady: number;
  cars: number;
};
export interface WorldSource {
  load(request: Scenario, signal: AbortSignal): District | Promise<District>;
}

const watts = (index: number) => district.watts[index]!;
const second: Profiles = {
  houses: district.housesB,
  houseBaseW: district.housesB.map((h) => watts(h.base)),
  housePvW: district.housesB.map((h) => watts(h.pv)),
};

function estate(data: (typeof district.runs)[number]['A'], profiles: Profiles): WorldRun {
  return {
    ...profiles,
    ...data,
    houseNetW: data.net.map(watts),
    cars: data.cars.map((car) => ({ ...car, chargingW: watts(car.charging) })),
  };
}

export function peaks(series: readonly number[]) {
  // The day starts at noon. Step 40 is the first night-rate interval.
  function peak(start: number, end: number) {
    const ratio = Math.max(...series.slice(start, end));
    return { ratio, step: series.indexOf(ratio, start) };
  }
  return { eveningPeak: peak(0, 40), nightPeak: peak(40, worldStepCount) };
}

export function blockSeries(block: readonly BlockStep[]) {
  return {
    block,
    blockRatio: block.map((step) => step.connectionRatio),
    floorGroupsW: block.map((step) => step.floorGroupsW),
  };
}

export const bundledWorld = {
  load({ nightShare, timers, batteryShare }: Scenario): District {
    const row = district.runs.find((r) => r.nightShare === nightShare && r.timers === timers);
    if (!row || batteryShare !== 0) {
      throw new RangeError('Scenario not available offline');
    }
    return {
      ...row,
      ...blockSeries(row.steps.map((step) => step.block)),
      A: estate(row.A, preview),
      B: estate(row.B, second),
    };
  },
};
export function savedWorld(request: Scenario) {
  if (request.batteryShare === 0 && [0, 0.5, 1].includes(request.nightShare)) {
    return bundledWorld.load(request);
  }
  return undefined;
}

export const worldStepCount = district.runs[0]!.steps.length;
const startMs = Date.parse(preview.start);

export function worldStep(instant: string) {
  return (Date.parse(instant) - startMs) / (stepMinutes * 60000);
}
export function worldInstant(step: number) {
  return new Date(startMs + step * stepMinutes * 60_000).toISOString();
}

export function houseReading(run: WorldRun, houseId: number, step: number) {
  const car = run.cars.find((entry) => entry.houseId === houseId);
  return {
    car,
    chargingW: car?.chargingW[step] ?? 0,
    baseW: run.houseBaseW[houseId]![step]!,
    pvW: run.housePvW[houseId]![step]!,
    netW: run.houseNetW[houseId]![step]!,
    cost: run.houseCost[houseId]!,
  };
}

export function loadingTone(ratio: number) {
  if (ratio > 1) {
    return 'overload';
  }
  return ratio >= 0.8 ? 'high' : 'normal';
}

export function houseFlow(watts: number) {
  return {
    tone: watts < 0 ? ('export' as const) : ('import' as const),
    intensity: Math.min(Math.abs(watts) / 7_200, 1),
  };
}
