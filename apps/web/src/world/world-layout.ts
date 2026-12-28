// SPDX-FileCopyrightText: 2026 Kilovista contributors
// SPDX-License-Identifier: Apache-2.0

import { bundledWorld } from './world-preview';

export const canvasCamera = { near: 0.1, far: 1800 };

type Point = readonly [x: number, z: number];

const reference = bundledWorld.load({ nightShare: 0, timers: 'SYNCHRONISED', batteryShare: 0 }).A;
// The two estates share plot coordinates. B occupies the first three streets.
export const estateLots = reference.houses.map((house) => ({
  ...house,
  x: house.x - 90,
  z: (house.feeder - 1.5) * 58 + (house.y % 160 < 40 ? -15 : 15),
}));

export const transformerPosition: Point = [-127, 0];
export const feederPaths = reference.feederRatios.map((_, feeder) => {
  const street = estateLots.filter((house) => house.feeder === feeder);
  const z = (street[0]!.z + street.at(-1)!.z) / 2;
  const lane = -111 + 2 * feeder;
  return {
    z,
    points: [transformerPosition, [lane, 0], [lane, z], [101, z]] satisfies Point[],
  };
});

// The local scene uses four model units per plot metre.
export const plotScale = 4;
export const estateCentre = { A: 0, B: -29 };
