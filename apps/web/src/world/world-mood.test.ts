// SPDX-FileCopyrightText: 2026 Kilovista contributors
// SPDX-License-Identifier: Apache-2.0

import { expect, it } from 'vitest';
import { equipmentParts } from './WorldEquipment';
import { seasonalLight } from './world-light';
import { representatives, routes, sites } from './game/district-layout';
import { forecastTone, arrowDirection, campaignCables } from './world-mood';
import { buildings, reflections } from './game/buildings';
import { landscape } from './game/landscape';

it('cools the winter ground and fades light between noon and night', () => {
  const autumn = seasonalLight('AUTUMN', 26);
  const winter = seasonalLight('WINTER', 26);
  expect(autumn.daylight).toBeCloseTo(0.3);
  expect(seasonalLight('WINTER', 0).daylight).toBe(1);
  expect(seasonalLight('AUTUMN', 40).daylight).toBe(0);
  expect(winter.palette.ground.b).toBeGreaterThan(autumn.palette.ground.b);
  expect(winter.palette.foliage).not.toEqual(autumn.palette.foliage);
});

it('keeps array counts proportional and roads connected to their sites', () => {
  for (const share of [0, 0.4, 0.65, 0.8, 0.85, 1]) {
    for (const id of ['A', 'B'] as const) {
      const plots = representatives(id, share);
      expect(plots).toHaveLength(id === 'A' ? 30 : 24);
      expect(plots.filter((p) => p.solar)).toHaveLength(Math.round(plots.length * share));
    }
  }
  expect(routes.map((r) => r.points.at(-1))).toEqual([sites.A, sites.B, sites.BLOCK]);
  expect(routes.every((r) => r.points[0] === sites.SUBSTATION)).toBe(true);
});

it('keeps night windows warm and equipment visible after the purchase sparkle clears', () => {
  const mood = {
    season: 'WINTER',
    equipment: ['CA', 'BB', 'BS', 'TA', 'IB'],
    panels: 0.4,
    added: [],
  } as const;
  const gear = equipmentParts(mood);
  const newGear = equipmentParts({ ...mood, added: ['BB'] });
  expect(newGear.lit.length).toBeGreaterThan(gear.lit.length);
  expect(gear.solid).toEqual(newGear.solid);
  expect(buildings(mood).lit.filter((p) => p[6] === 0x00ffff)).toHaveLength(10);
  expect(buildings(mood).lit.filter((p) => p[6] === 0xffdb62).length).toBeGreaterThan(54 * 2);
  const night = seasonalLight('AUTUMN', 40);
  expect(night.palette.sunlight).toBeGreaterThanOrEqual(0.7);
  expect(night.palette.ground.b).toBeGreaterThan(0.02);
  expect(landscape(night).pools.length).toBeGreaterThan(8);
});

it('switches lamps and windows at Warsaw twilight on the noon-based clock', () => {
  for (const season of ['SPRING', 'SUMMER'] as const) {
    const noon = seasonalLight(season, 4);
    const evening = seasonalLight(season, 26);
    const night = seasonalLight(season, 40);
    expect(noon.daylight).toBe(1);
    expect(noon.glint).toBe(true);
    expect(evening.glint).toBe(false);
    expect(evening.daylight).toBeGreaterThan(0.5);
    expect(evening.lightsOn).toBe(false);
    expect(night.daylight).toBe(0);
    expect(night.lightsOn).toBe(true);
    expect(landscape(noon).pools).toHaveLength(0);
    expect(landscape(night).pools.length).toBeGreaterThan(8);
    const mood = { season, panels: 0.8, equipment: [], added: [] };
    expect(buildings(mood, noon.lightsOn).glow).toHaveLength(0);
    expect(buildings(mood, night.lightsOn).glow.length).toBeGreaterThan(54 * 2);
  }
  // 20:30, 21:00, then 04:45 the next morning.
  expect(seasonalLight('SPRING', 34).lightsOn).toBe(true);
  expect(seasonalLight('SUMMER', 34).lightsOn).toBe(false);
  expect(seasonalLight('SUMMER', 36).lightsOn).toBe(true);
  expect(seasonalLight('SPRING', 67).daylight).toBeCloseTo(0.125);
  expect(seasonalLight('SUMMER', 67).daylight).toBeCloseTo(0.146);
});

it.each([
  ['AUTUMN', 0.4, 22],
  ['SPRING', 0.8, 43],
  ['SUMMER', 0.85, 46],
] as const)('renders the %s panel share on cottage roofs', (season, panels, count) => {
  const parts = buildings({ season, panels, equipment: [], added: [] });
  const panelsOnHouses = parts.lit.filter((p) => p[6] === 0x142e66 && p[7] === Math.PI / 4);
  expect(panelsOnHouses).toHaveLength(count);
});

it('reverses exporting cables without changing their loading tones', () => {
  const traces = [
    [0.9, -0.9],
    [-1.1, 1.1],
    [0, -0.0001],
  ];
  const first = campaignCables(traces, 0, true);
  const next = campaignCables(traces, 1, true);
  expect(first.tones).toEqual(['high', 'overload', 'normal']);
  expect(next.tones).toEqual(first.tones);
  expect(Array.from(first.power, (p) => arrowDirection(p, true))).toEqual([1, -1, 0]);
  expect(Array.from(next.power, (p) => arrowDirection(p, true))).toEqual([-1, 1, -1]);
  expect(arrowDirection(-50, false)).toBe(0);
  expect(campaignCables(traces, 1, false).tones).toEqual(['normal', 'normal', 'normal']);
});

it('puts paired glints only on exporting estates with panels', () => {
  expect(reflections(0, true, true).glow).toHaveLength(0);
  expect(reflections(0.8, false, false).glow).toHaveLength(0);
  expect(reflections(0.8, true, false).glow).toHaveLength(24 * 2);
  expect(reflections(0.8, false, true).glow).toHaveLength(19 * 2);
});

it('keeps three muted autumn crowns after dusk and the same moonlight past midnight', () => {
  const dusk = seasonalLight('AUTUMN', 26);
  expect(dusk.moonlight).toBe(0);
  expect(dusk.palette.foliageTint).toBe(1);
  const night = seasonalLight('AUTUMN', 40);
  expect(seasonalLight('AUTUMN', 56)).toEqual(night);
  expect(night.palette.foliageTint).toBeLessThan(1);
  const trees = landscape(night).trees;
  expect(new Set(trees.map((tree) => tree[6])).size).toBe(3);
  expect(trees.every((tree) => tree[6] >> 16 > (tree[6] & 255))).toBe(true);
  expect(night.palette.ground.g).toBeGreaterThan(0.02);
  expect(night.palette.ground.g).toBeLessThan(dusk.palette.ground.g);
  expect(night.palette.water).toBe(dusk.palette.water);
  for (const season of ['WINTER', 'SPRING', 'SUMMER'] as const) {
    expect(seasonalLight(season, 40).moonlight).toBe(0);
  }
});

it('reserves amber for uncertain imports and allows inverter rounding', () => {
  expect([0.95, 0.951, 1, 1.049, 1.05, -1 - 4 * Number.EPSILON, -1.001].map(forecastTone)).toEqual([
    'normal',
    'high',
    'high',
    'high',
    'overload',
    'normal',
    'overload',
  ]);
  expect(campaignCables([[-1], [-1.02], [1.03]], 0, true, true).tones).toEqual([
    'normal',
    'overload',
    'high',
  ]);
});
