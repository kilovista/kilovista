// SPDX-FileCopyrightText: 2026 Kilovista contributors
// SPDX-License-Identifier: Apache-2.0

import { expect, it } from 'vitest';
import { seasonalLight } from './world-light';
import { estateGround, homes, installationOrder, plot, signals } from './estate-model';
import { bundledWorld } from './world-preview';

const district = bundledWorld.load({ nightShare: 1, batteryShare: 0, timers: 'SYNCHRONISED' });

it.each(['A', 'B'] as const)('places panels and storage on the seeded lots in %s', (key) => {
  const run = district[key];
  const order = installationOrder[key];
  const pv = run.houses.filter((h) => h.hasPv).map((h) => h.id);
  expect(new Set(order)).toEqual(new Set(run.houses.map((h) => h.id)));
  expect(new Set(order.slice(0, pv.length))).toEqual(new Set(pv));
  const parts = homes({ ...run, batteryShare: 0.25 });
  expect(parts.solid.filter((p) => p[3] === 46 && p[4] === 29)).toHaveLength(run.houses.length);
  const panels = parts.lit.filter((p) => p[6] === 0x799acb);
  expect(panels).toHaveLength(pv.length);
  for (const id of pv) {
    const { x, z } = plot(id);
    expect(panels.some((p) => p[0] === x && p[2] === z + 12.4)).toBe(true);
  }
  expect(parts.lit.filter((p) => p[6] === 0x33ffa1)).toHaveLength(order.length / 4);
});

it('lights plugs only on charging intervals and keeps flow separate from equipment', () => {
  const run = district.A;
  const charging = run.cars.filter((c) => c.chargingW[40]! > 0);
  expect(charging.length).toBeGreaterThan(0);
  const night = signals(run, 40, true);
  expect(night.glow).toHaveLength(charging.length);
  expect(signals(run, 26, true).glow).toHaveLength(0);
  expect(signals(run, 40, false).glow).toEqual(night.glow);
  expect(signals(run, 40, false).pools).toHaveLength(0);
  const noon = signals(run, 0, true);
  expect(noon.pools.filter((p) => p[6] === 0x27ffa7)).toHaveLength(
    run.houseNetW.filter((trace) => trace[0]! < 0).length,
  );
});

it.each(['A', 'B'] as const)('warms nearby leaves and roads in existing batches in %s', (key) => {
  const run = district[key];
  const count = run.feederRatios.length;
  const night = seasonalLight('AUTUMN', 40);
  const land = estateGround(count, night);
  const unlit = estateGround(count, { ...night, moonlight: 0 });
  expect(land.pools.length).toBeGreaterThan(unlit.pools.length);
  expect(land.lit).toEqual(unlit.lit);
  const hedges = homes(run, 2, night.moonlight);
  const original = homes(run, 2);
  for (const [warm, base] of [
    [land, unlit],
    [hedges, original],
  ] as const) {
    expect(warm.trees).toHaveLength(base.trees.length);
    const red = warm.trees.map((tree, i) => (tree[6] >> 16) - (base.trees[i]![6] >> 16));
    expect(Math.max(...red)).toBeGreaterThan(0);
    expect(Math.min(...red)).toBe(0);
  }
});
