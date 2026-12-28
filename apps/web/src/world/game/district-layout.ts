// SPDX-FileCopyrightText: 2026 Kilovista contributors
// SPDX-License-Identifier: Apache-2.0

import type { WorldSite } from '../world-mood';

export type Point = readonly [number, number];
export const angle = (32 * Math.PI) / 180;
export const modelScale = 0.25;

// Lay out street junctions in the 1036-wide orthographic projection. Invert the
// projection once, so buildings, road widths and light pools live in world space.
export function ground(u: number, v: number): Point {
  const depth = (v - 388) / Math.sin(angle);
  return [(depth + u - 518) * Math.SQRT1_2, (depth - u + 518) * Math.SQRT1_2];
}

export const sites = {
  A: ground(790, 721),
  B: ground(870, 282),
  BLOCK: ground(142, 461),
  SUBSTATION: ground(137, 677),
};
// The open wedge south of the block junction, east of the main feeder.
export const square = { center: ground(279, 600), bays: [-42, 0, 42], scale: 1.15 };
const junction = ground(208, 505);
export const routes = [
  { points: [sites.SUBSTATION, ground(243, 733), ground(762, 733), sites.A] },
  { points: [sites.SUBSTATION, ground(208, 630), junction, ground(745, 334), sites.B] },
  { points: [sites.SUBSTATION, ground(208, 630), junction, sites.BLOCK] },
];

function anchor(site: WorldSite, height: number) {
  const [x, z] = sites[site];
  return [x * modelScale, height * modelScale, z * modelScale] as const;
}

export const gameAnchors = {
  A: anchor('A', 54),
  B: anchor('B', 64),
  C: anchor('BLOCK', 274),
  station: anchor('SUBSTATION', 84),
};

export const blocks = {
  A: { origin: ground(739, 413), columns: 5 },
  B: { origin: ground(765, 81), columns: 4 },
};
export const pitch = { x: 84, z: 87 };
export const houseSize = { x: 48, z: 43 };

export function representatives(estate: keyof typeof blocks, share: number, extra = 0) {
  const {
    origin: [x, z],
    columns,
  } = blocks[estate];
  const count = columns * 6;
  // Fit a seventh row into the existing streets and leave the original solar share intact.
  const spacing = extra ? (pitch.z * 6) / 7 : pitch.z;
  // Eleven is coprime to both block sizes. Keep existing arrays as the share rises.
  return Array.from({ length: count + extra }, (_, i) => ({
    x: x + (i % columns) * pitch.x,
    z: z + Math.floor(i / columns) * spacing + (spacing - pitch.z) / 2,
    solar: i < count && (i * 11) % count < Math.round(share * count),
  }));
}
