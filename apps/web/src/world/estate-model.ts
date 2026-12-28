// SPDX-FileCopyrightText: 2026 Kilovista contributors
// SPDX-License-Identifier: Apache-2.0

import { Color } from 'three';
import { cabinet } from './WorldEquipment';
import { array, cottage } from './game/buildings';
import { halo, model, type Model } from './game/Model';
import { grove, lamp, river, strip, terrain } from './game/landscape';
import { estateLots, feederPaths, plotScale, transformerPosition } from './world-layout';
import type { seasonalLight } from './world-light';
import { houseFlow, houseReading, type WorldRun } from './world-preview';

// WorldEstate.generate uses seed 2026 for A and the district’s second-estate seed for B.
// The second Collections.shuffle after car allocation sets both PV and battery order.
export const installationOrder = {
  A: [
    13, 64, 30, 3, 2, 9, 15, 59, 40, 52, 18, 41, 17, 0, 69, 14, 21, 1, 25, 39, 4, 61, 5, 33, 55, 32,
    65, 16, 8, 58, 35, 60, 53, 67, 78, 68, 28, 76, 43, 56, 66, 22, 70, 26, 51, 29, 7, 49, 10, 73,
    72, 11, 63, 79, 50, 74, 20, 46, 27, 62, 12, 57, 31, 45, 24, 23, 19, 44, 34, 77, 36, 48, 38, 37,
    47, 54, 6, 42, 75, 71,
  ],
  B: [
    31, 15, 5, 12, 23, 54, 37, 17, 38, 33, 29, 43, 45, 6, 41, 7, 35, 58, 47, 9, 18, 25, 4, 20, 57,
    28, 10, 21, 52, 19, 22, 0, 1, 36, 44, 53, 42, 32, 27, 13, 30, 24, 46, 8, 3, 40, 16, 14, 51, 34,
    49, 11, 56, 50, 48, 59, 2, 26, 39, 55,
  ],
};

export function plot(id: number) {
  const { x, z, feeder } = estateLots[id]!;
  return { x: x * plotScale, z: z * plotScale, street: feederPaths[feeder]!.z * plotScale };
}

const lampRows = feederPaths.map(({ z }) => ({
  street: [-360, -200, -40, 120, 280].map((x) => ({ x, z: z * plotScale - 22 })),
  curb: [-454, 434].map((x) => ({ x, z: z * plotScale })),
}));

// Bake the nearest lamp's spill into the existing crown and hedge instances.
function lightLeaves(m: Model, count: number, strength: number) {
  if (!strength) {
    return;
  }
  const lamps = lampRows.slice(0, count).flatMap(({ street, curb }) => [...street, ...curb]);
  const amber = new Color(0xffa43d);
  const leaf = new Color();
  const radius = 130;
  m.trees = m.trees.map((tree) => {
    const [x, , z] = tree;
    let distanceSq = radius ** 2;
    for (const pole of lamps) {
      distanceSq = Math.min(distanceSq, (x - pole.x) ** 2 + (z - pole.z) ** 2);
    }
    if (distanceSq === radius ** 2) {
      return tree;
    }
    const spill = 0.48 * strength * (1 - Math.sqrt(distanceSq) / radius) ** 2;
    const lit: [...typeof tree] = [...tree];
    lit[6] = leaf.setHex(tree[6]).lerp(amber, spill).getHex();
    return lit;
  });
}

function streetLighting(m: Model, count: number, strength: number) {
  const spill = new Color(0x743408).multiplyScalar(strength).getHex();
  const curbLight = new Color(0xff9944).multiplyScalar(strength).getHex();
  for (const { street, curb } of lampRows.slice(0, count)) {
    for (const { x, z } of street) {
      lamp(m, x, z);
      if (strength) {
        // Extend the pool across the carriageway, below the feeder ribbon.
        m.pools.push([x, 2.9, z + 38, 172, 142, 1, spill, -Math.PI / 2]);
      }
    }
    if (strength) {
      // Low curb lights keep the junctions visible above the roofs at estate zoom.
      for (const { x, z } of curb) {
        m.pools.push([x, 2.9, z, 202, 202, 1, curbLight, -Math.PI / 2]);
        halo(m, x, 4, z, 36, curbLight);
      }
    }
  }
}

export function estateGround(count: number, light: ReturnType<typeof seasonalLight>) {
  const { m, colors } = terrain(light);
  const north = feederPaths[0]!.z * plotScale;
  const south = feederPaths[count - 1]!.z * plotScale;
  river(m, count === 4 ? 570 : 510);
  for (const side of [-430, 410]) {
    strip(m, [side, north - 8], [side, south + 8], 51, 1.3, 0x9392a4);
    strip(m, [side, north - 8], [side, south + 8], 44, 1.8, 0x434964);
  }
  for (const [feeder, { z }] of feederPaths.slice(0, count).entries()) {
    const lane = z * plotScale;
    strip(m, [-430, lane], [410, lane], 49, 1.2, 0x9392a4);
    strip(m, [-430, lane], [410, lane], 40, 2, 0x444b69);
    for (const { x } of lampRows[feeder]!.street) {
      grove(m, [x, lane - 116], colors, x + lane + 900, 0.42);
    }
  }
  streetLighting(m, count, light.moonlight);
  for (let i = 0; i < 18; i++) {
    const k = i * 74 - 630;
    grove(m, [k, north - 225], colors, i + 3);
    grove(m, [k, south + 222], colors, i + 20, 0.78);
    if (k < south + 200) {
      grove(m, [563, k], colors, i + 40);
    }
    if (Math.abs(k) > 130) {
      grove(m, [-552, k], colors, i + 61);
    }
  }
  for (let i = 0; i < 16; i++) {
    const k = i * 88 - 742;
    grove(m, [k, north - 362 - 60 * Math.sin(i)], colors, i + 95);
    grove(m, [-703 + 53 * Math.cos(i), k], colors, i + 112);
  }
  const tx = transformerPosition[0] * plotScale;
  strip(m, [tx, 0], [-430, 0], 42, 1.7, 0x747995);
  cabinet(m, [tx, 0], 65, 56);
  lightLeaves(m, count, light.moonlight);
  return m;
}

function trim(m: Model, x: number, z: number) {
  m.solid.push(
    [x, 15, z + 20, 8, 18, 2, 0x573e38],
    [x, 25, z + 22, 11, 1, 6, 0x354576],
    [x, 5, z + 25, 14, 3, 9, 0xaba8ad],
    [x, 3, z + 40, 11, 1, 23, 0x9494a2],
    [x - 14, 48, z - 9, 6, 16, 6, 0xb69387],
    [x - 14, 56, z - 9, 7, 2, 7, 0x4e5060],
  );
  for (const dx of [-12, 10]) {
    m.solid.push(
      [x + dx, 20, z + 21.3, 1, 12, 1, 0x8e6341],
      [x + dx, 20, z + 21.3, 9, 1, 1, 0x8e6341],
      [x + dx, 13, z + 22, 12, 1, 4, 0xffe6d3],
    );
  }
  for (const sign of [-1, 1]) {
    m.solid.push([x + 23.5, 41, z + sign * 10.75, 2, 3, 32, 0x7183ad, (sign * Math.PI) / 4]);
    m.solid.push([x + sign * 22, 18, z + 20.5, 1.4, 26, 1.4, 0x888096]);
  }
  m.solid.push([x, 52, z, 49, 2, 3, 0x52669e]);
  m.lit.push([x + 2, 15, z + 21.3, 1, 1, 1, 0xffc760]);
  m.pools.push([x, 4, z + 25, 60, 62, 1, 0xff9033, -Math.PI / 2]);
}

export function homes(run: WorldRun, focus?: number, moonlight = 0) {
  const m = model();
  const order = run.houses.length === 80 ? installationOrder.A : installationOrder.B;
  const installed = new Set(order.slice(0, Math.round(order.length * (run.batteryShare ?? 0))));
  for (const { id, hasPv, hasCar } of run.houses) {
    const { x, z, street } = plot(id);
    cottage(m, x, z, id, false, id === focus);
    if (hasPv) {
      array(m, x, 42.6, z + 12.4, Math.PI / 4, false);
    }
    if (id === focus) {
      trim(m, x, z);
    }
    if (hasCar) {
      m.solid.push([x + 24, 12, z + 12, 2, 6, 4, 0x273652]);
      m.solid.push([x + 35, 2, (street + z) / 2 + 12, 20, 1, Math.abs(street - z) + 33, 0x696b81]);
    }
    if (installed.has(id)) {
      m.solid.push([x + 21, 10, z + 26, 10, 16, 9, 0xb6c4df]);
      m.lit.push([x + 26.5, 10, z + 26, 1, 12, 4, 0x33ffa1]);
    }
  }
  lightLeaves(m, run.feederRatios.length, moonlight);
  return m;
}

export function parkingPlaces(
  run: WorldRun,
  step: number,
  focus?: number,
  tutorialCharging?: boolean,
) {
  return run.cars.flatMap(({ houseId, chargingW }) => {
    if (tutorialCharging !== undefined && houseId !== focus) {
      return [];
    }
    const { x, z } = plot(houseId);
    return [{ x: x + 35, z: z + 15, charging: tutorialCharging ?? chargingW[step]! > 0 }];
  });
}

export function signals(
  run: WorldRun,
  step: number,
  energyFlow: boolean,
  focus?: number,
  tutorialCharging?: boolean,
) {
  const m = model();
  for (const { x, z, charging } of parkingPlaces(run, step, focus, tutorialCharging)) {
    if (charging) {
      halo(m, x - 11, 13, z - 3, 20, 0x009d9b);
    }
  }
  if (tutorialCharging !== undefined) {
    return m;
  }
  for (const { id } of run.houses) {
    const { x, z, street } = plot(id);
    const { netW } = houseReading(run, id, step);
    if (energyFlow && netW !== 0) {
      const { tone, intensity } = houseFlow(netW);
      const color = tone === 'export' ? 0x27ffa7 : 0xffae33;
      m.lit.push([x, 30.5, z + 22, 46, 2.1 + intensity, 1.8, color]);
      m.pools.push([x, 3, z + 26, 61 + 30 * intensity, 45, 1, color, -Math.PI / 2]);
      if (id === focus) {
        strip(m, [x + 12, street], [x + 12, z], 2, 3.2, color);
      }
    }
  }
  return m;
}
