// SPDX-FileCopyrightText: 2026 Kilovista contributors
// SPDX-License-Identifier: Apache-2.0

import { cottage, trim } from './buildings';
import { grove } from './landscape';
import { halo, model, shadow, type Model } from './Model';
import type { Direction } from './case-roof';

export const lots = Array.from({ length: 8 }, (_, i) => ({
  x: -97 + (i % 4) * 75,
  z: i < 4 ? -52 : 63,
}));

// Local +Z faces south before the turn and west afterwards.
// Each module has its own dark face above a silver backing.
function modules(direction: Direction, count: number) {
  const split = direction === 'SPLIT';
  const columns = count / 2;
  const rows = split ? 1 : 2;
  const width = 44 / columns,
    depth = 12.5;
  const panels = model();
  for (const sign of split ? [-1, 1] : [direction === 'EAST' ? -1 : 1]) {
    for (let i = 0; i < columns; i++) {
      for (let j = 0; j < rows; j++) {
        const x = (i - (columns - 1) / 2) * width;
        const v = (j - (rows - 1) / 2) * depth * Math.SQRT1_2;
        const slope = (sign * Math.PI) / 4;
        const y = 42.4 + v,
          z = sign * (12.15 - v);
        panels.solid.push([x, y, z, width, 0.65, depth, 0xc0e5ff, slope]);
        panels.lit.push([
          x,
          y + 0.28,
          z + sign * 0.28,
          width - 0.65,
          0.4,
          depth - 0.72,
          0x0b3066,
          slope,
        ]);
      }
    }
  }
  return panels;
}

export function home(direction: Direction, count: number) {
  const m = model();
  cottage(m, 0, 0, 0, false, true, true);
  m.lit = m.lit.map(([x, y, z, w, h, d, , rx, ry]) => [
    x,
    y,
    z,
    w,
    h,
    d,
    0xffffff,
    rx ?? 0,
    ry ?? 0,
  ]);
  // Project the glow straight over the glass, including after the house turns.
  m.glow = m.lit.map(([x, y, z, w]) => [x, y, z, w * 3.4, w * 3.4, 1, 0xff9632]);
  if (direction !== 'SOUTH') {
    m.solid.push(
      [24.2, 17, -5, 1, 19, 0.8, 0x956447],
      [24.2, 19, -5, 1, 0.8, 13, 0x956447],
      [24, 7, -5, 3, 1, 16, 0xf5ebdf],
    );
  }
  trim(m, direction === 'SOUTH');
  const panels = modules(direction, count);
  m.solid.push(...panels.solid);
  return { m, faces: panels.lit };
}

function transformer(m: Model) {
  const x = -158;
  shadow(m, x, 0, 74);
  m.solid.push(
    [x, 4, 0, 35, 5, 32, 0x41445c],
    [x, 17, 0, 30, 24, 26, 0x999fb8],
    [x, 30, 0, 31, 2, 27, 0xdedff5],
    [x, 31, 0, 17, 1, 15, 0x8c93b1],
  );
  for (let i = -3; i <= 3; i++) {
    m.solid.push([x + i * 3.1, 17, 14, 1.8, 17, 3, 0x454a64]);
  }
  m.lit.push([-142.6, 17, 0, 1.3, 18, 16, 0xffd85a]);
  halo(m, -142, 15, 0, 34);
  halo(m, -142, 15, 0, 18, 0xffd26c);
}

export function street() {
  const m = model();
  m.solid.push([0, 0, 0, 3000, 3, 3000, 0x8e9c4a]);
  for (const z of [-98, 0, 111]) {
    const width = z === 0 ? 32 : 17;
    m.solid.push(
      [0, 1.6, z, 1600, 0.6, width + 4, 0xb7afbb],
      [0, 1.95, z, 1600, 0.45, width, 0x555f7b],
    );
  }
  transformer(m);
  const leaves = [0x587e37, 0x95b85e, 0x58903d, 0x79a943, 0x98be63, 0x386438];
  for (let i = 0; i < 72; i++) {
    const x = ((i % 18) - 8.5) * 34;
    const z = [-130, -160, 169, 214][Math.floor(i / 18)]!;
    grove(m, [x, z], leaves, i, 0.56);
  }
  grove(m, [-158, 44], leaves, 83, 0.32);
  grove(m, [-152, -67], leaves, 89, 0.35);
  for (const { x, z } of lots) {
    shadow(m, x, z, 117);
    if (z < 0) {
      m.solid.push([x + 30, 12, -22, 1, 22, 1, 0x30304a], [x + 30, 24, -22, 4, 2, 4, 0x676581]);
      m.lit.push([x + 30, 22, -22, 3.8, 2, 3.8, 0xffe7ac]);
    }
  }
  return m;
}
