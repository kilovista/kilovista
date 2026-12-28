// SPDX-FileCopyrightText: 2026 Kilovista contributors
// SPDX-License-Identifier: Apache-2.0

import { describe, expect, it } from 'vitest';
import { worldEstateRequested } from '../navigation/view-state';
import { clock as time } from '../ui/format';
import { estateLots, feederPaths } from './world-layout';
import { daylightAt } from './world-light';
import {
  bundledWorld,
  timerModes,
  houseFlow,
  houseReading,
  loadingTone,
  worldStepCount,
} from './world-preview';

import bundle from './data/world-preview.json';

const worldPreview = {
  ...bundle,
  runs: [0, 0.5, 1].map(
    (nightShare) => bundledWorld.load({ nightShare, timers: 'SYNCHRONISED', batteryShare: 0 }).A,
  ),
};

describe('world preview bundle', () => {
  it('aligns quarter-hour readings with all houses, cars and feeders', () => {
    expect(worldPreview.stepMinutes).toBe(15);
    expect(worldStepCount).toBe(96);
    expect(worldPreview.houses).toHaveLength(80);
    expect(worldPreview.houses.map(({ id }) => id)).toEqual(
      Array.from({ length: 80 }, (_, id) => id),
    );
    const cars = worldPreview.houses.filter(({ hasCar }) => hasCar).map(({ id }) => id);
    for (const run of worldPreview.runs) {
      expect(run.cars.map(({ houseId }) => houseId)).toEqual(cars);
      expect(run.cars.every(({ ready }) => typeof ready === 'boolean')).toBe(true);
      expect(run.houseCost).toHaveLength(80);
      expect(run.feederRatios).toHaveLength(4);
      expect(run.houseNetW).toHaveLength(80);
      for (const series of [
        run.transformerW,
        run.demandW,
        run.transformerRatio,
        ...run.feederRatios,
        ...run.houseNetW,
      ]) {
        expect(series).toHaveLength(96);
      }
      for (const peak of [run.eveningPeak, run.nightPeak]) {
        expect(run.transformerRatio[peak.step]).toBe(peak.ratio);
      }
    }
  });

  it('reads the Java power parts and reconciles every interval to within one watt', () => {
    let maximumError = 0;
    for (const run of worldPreview.runs) {
      for (const { id } of worldPreview.houses) {
        for (let step = 0; step < worldStepCount; step += 1) {
          const { baseW, chargingW, pvW, netW } = houseReading(run, id, step);
          maximumError = Math.max(maximumError, Math.abs(baseW + chargingW - pvW - netW));
        }
      }
    }
    expect(maximumError).toBeLessThanOrEqual(1);
    const reading = houseReading(worldPreview.runs[2]!, 12, 40);
    expect(reading.chargingW).toBe(7200);
    expect(reading.car).toMatchObject({
      arrival: '2026-11-07T15:30:00Z',
      departure: '2026-11-08T05:15:00Z',
      needWh: 8283,
      shortWh: 0,
      ready: true,
    });
  });

  it('gives each street 20 houses and places the transformer at the head', () => {
    expect(feederPaths).toHaveLength(4);
    for (const [feeder, street] of feederPaths.entries()) {
      const lots = estateLots.filter((house) => house.feeder === feeder);
      expect(lots).toHaveLength(20);
      expect(lots.filter((house) => house.z < street.z)).toHaveLength(10);
      expect(street.points[0]?.[0]).toBeLessThan(Math.min(...lots.map((house) => house.x)));
    }
  });

  it('uses the estate time zone through midnight and the following noon', () => {
    expect([0, 40, 48, 95, 96].map((step) => time(step))).toEqual([
      '12:00',
      '22:00',
      '00:00',
      '11:45',
      '12:00',
    ]);
  });

  it('dims at sunset and stays dark overnight before dawn', () => {
    expect([0, 20, 24, 40, 72, 76, 80, 95].map(daylightAt)).toEqual([1, 0.5, 0, 0, 0, 0.5, 1, 1]);
  });

  it('accepts only its own query keys', () => {
    expect(worldEstateRequested(new URLSearchParams('world=estate'))).toBe(true);
    for (const query of ['world=other', 'world=estate&world=estate', 'world=estate&extra=1']) {
      expect(worldEstateRequested(new URLSearchParams(query))).toBe(false);
    }
  });
});

describe('world scene colours', () => {
  it.each([
    [0.7999, 'normal'],
    [0.8, 'high'],
    [1, 'high'],
    [1.0001, 'overload'],
  ])('maps feeder loading %s to %s', (ratio, tone) => {
    expect(loadingTone(ratio)).toBe(tone);
  });

  it('uses the sign and magnitude of net power for the house glow', () => {
    expect(houseFlow(0)).toEqual({ tone: 'import', intensity: 0 });
    expect(houseFlow(-1800)).toEqual({ tone: 'export', intensity: 0.25 });
    expect(houseFlow(3600)).toEqual({ tone: 'import', intensity: 0.5 });
    expect(houseFlow(8400)).toEqual({ tone: 'import', intensity: 1 });
  });
});

describe('offline district source', () => {
  it('decodes all nine runs and reconciles each house to integer watts', () => {
    let error = 0;
    for (const nightShare of [0, 0.5, 1]) {
      for (const timers of timerModes) {
        const result = bundledWorld.load({ nightShare, timers, batteryShare: 0 });
        expect(result.substationRatio).toHaveLength(96);
        expect(result.blockRatio).toHaveLength(96);
        expect(result.block).toHaveLength(96);
        expect(result.blockReady).toBe(true);
        // The bundle rounds ratios to four decimal places and powers to whole watts.
        result.block.forEach(({ connectionW }, i) => {
          expect(Math.abs(connectionW - result.blockRatio[i]! * 250000)).toBeLessThanOrEqual(13);
        });
        expect(result.floorGroupsW).toHaveLength(96);
        expect(result.floorGroupsW.every((row) => row.length === 3)).toBe(true);
        expect(result.carsReady).toBe(92);
        expect(result.A.houses).toHaveLength(80);
        expect(result.B.houses).toHaveLength(60);
        for (const run of [result.A, result.B]) {
          expect(run.feederRatios).toHaveLength(run.houses.length / 20);
          for (const { id } of run.houses) {
            for (let step = 0; step < 96; step++) {
              const { baseW, pvW, chargingW, netW } = houseReading(run, id, step);
              error = Math.max(error, Math.abs(baseW + chargingW - pvW - netW));
            }
          }
        }
      }
    }
    expect(error).toBeLessThanOrEqual(1);
  });
  it('rejects unsupported scenarios and unrelated query keys', () => {
    for (const [nightShare, batteryShare] of [
      [0.25, 0],
      [1, 0.5],
    ] as const) {
      expect(() => bundledWorld.load({ nightShare, timers: 'COORDINATED', batteryShare })).toThrow(
        'not available offline',
      );
    }
    for (const query of [
      'world=district',
      'world=estate&estate=B&house=12&night=50&timers=staggered',
    ]) {
      expect(worldEstateRequested(new URLSearchParams(query))).toBe(true);
    }
    expect(worldEstateRequested(new URLSearchParams('world=district&night=50&night=0'))).toBe(
      false,
    );
  });
});
