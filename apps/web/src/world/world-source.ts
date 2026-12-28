// SPDX-FileCopyrightText: 2026 Kilovista contributors
// SPDX-License-Identifier: Apache-2.0

import { createKilovistaClient, type WorldDay, type WorldDayEstate } from '../api/client';
import {
  blockSeries,
  peaks,
  worldStepCount,
  type District,
  type Scenario,
  type WorldRun,
  type WorldSource,
} from './world-preview';

function estate(
  { houses, cars, transformerRatio, feederRatios }: WorldDayEstate,
  { batteryShare }: Scenario,
): WorldRun {
  const owners = new Set(cars.map((car) => car.houseId));
  const sum = (field: 'netW' | 'pvW') =>
    transformerRatio.map((_, step) =>
      houses.reduce((total, house) => total + house[field][step]!, 0),
    );
  const transformerW = sum('netW');
  const solarW = sum('pvW');
  return {
    batteryShare,
    cars,
    transformerRatio,
    feederRatios,
    transformerW,
    solarW,
    ...peaks(transformerRatio),
    demandW: transformerW.map((net, i) => net + solarW[i]!),
    houses: houses.map((house) => ({ ...house, hasCar: owners.has(house.id) })),
    houseBaseW: houses.map((house) => house.baseW),
    housePvW: houses.map((house) => house.pvW),
    houseNetW: houses.map((house) => house.netW),
    houseCost: houses.map((house) => house.cost),
  };
}

function district(day: WorldDay, selection: Scenario): District {
  const { substationRatio, carsReady, blockReady } = day;
  if (substationRatio.length !== worldStepCount || day.block.length !== worldStepCount) {
    throw new Error('Incomplete district day');
  }
  const block = day.block.map((step) => ({
    ...step,
    connectionW:
      step.floorGroupsW.reduce((sum, watts) => sum + watts, 0) +
      step.heatPumpW +
      step.chargingW -
      step.pvW,
  }));
  return {
    substationRatio,
    carsReady,
    blockReady,
    ...peaks(substationRatio),
    A: estate(day.estateA, selection),
    B: estate(day.estateB, selection),
    ...blockSeries(block),
    cars: day.carsTotal,
  };
}

export class LiveWorldSource implements WorldSource {
  private readonly cache = new Map<string, District>();

  private readonly transport: typeof fetch;
  constructor(transport: typeof fetch = (...request) => fetch(...request)) {
    this.transport = transport;
  }

  async load(request: Scenario, signal: AbortSignal) {
    const { nightShare, timers, batteryShare } = request;
    const key = [Math.round(nightShare * 100), timers.toLowerCase(), batteryShare * 100].join('-');
    signal.throwIfAborted();
    const cached = this.cache.get(key);
    if (cached) {
      this.cache.delete(key);
      this.cache.set(key, cached);
      return cached;
    }
    const client = createKilovistaClient(location.origin, (url, init) =>
      this.transport(url, { ...init, signal }),
    );
    const day = await client.getWorldDay(key);
    signal.throwIfAborted();
    const result = district(day, request);
    this.cache.set(key, result);
    if (this.cache.size > 24) {
      this.cache.delete(this.cache.keys().next().value!);
    }
    return result;
  }
}
