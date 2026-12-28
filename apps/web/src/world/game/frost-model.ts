// SPDX-FileCopyrightText: 2026 Kilovista contributors
// SPDX-License-Identifier: Apache-2.0

import { MathUtils } from 'three';
import { cottage, trim } from './buildings';
import { halo, model, shadow, type Model } from './Model';
import { seasonalLight } from '../world-light';

import { blend, lantern } from './lantern';

function wood(m: Model, frost: number, day: number) {
  for (let i = 0; i < 42; i++) {
    const x = i < 24 ? -81 + (i % 12) * 14 : i < 36 ? -47 - (i % 2) * 14 : 56 + (i % 2) * 15;
    const z =
      i < 24 ? -40 - 16 * Math.floor(i / 12) : i < 36 ? -23 + (i - 24) * 7 : -27 + (i - 36) * 7;
    const size = 10 + ((i * 17) % 7);
    const y = 15 + ((i * 13) % 17);
    const icy = blend(0x516ea3, 0xdaedff, ((i * 7) % 11) / 11);
    const bare = [0x9c6264, 0x775974, 0x5c6384, 0x845d53, 0x475678][i % 5]!;
    const tint = blend(bare, icy, frost);
    shadow(m, x, z, 52);
    m.solid.push([x, y / 2, z, 4, y, 4, 0x51382b], [x, 4, z, 4.4, 6, 4.4, 0x362326]);
    m.trees.push([
      x,
      y,
      z,
      size,
      size * 1.14,
      size,
      blend(0x29497d, tint, 0.37 + day * 0.63),
      0,
      i,
    ]);
  }
}

export function winter(step: number, wallC100: number, pumpW: number) {
  const m = model();
  const { daylight: day } = seasonalLight('WINTER', step);
  const frost = MathUtils.smoothstep(step, 20, 24);
  const heat = MathUtils.clamp((wallC100 - 1960) / 200, 0, 1);
  const wall = blend(0x6a8ad1, 0xffad5a, heat * heat);
  const roof = blend(blend(0x9292b5, 0xc0d6ff, frost), blend(0xc8cbdf, 0xe1ecff, frost), day);
  const leaf = blend(0x607a99, 0x718eb8, frost);
  const snow = blend(0x977f86, 0xa2bad9, frost);
  m.solid.push(
    [0, 1, 0, 600, 2, 600, blend(blend(0x816f85, 0x6584bf, frost), snow, 0.25 + day * 0.75)],
    [0, 2, 50, 500, 0.6, 17, 0xb7bdce],
    [0, 2.2, 50, 500, 0.5, 15, 0x515e7b],
  );
  wood(m, frost, day);
  cottage(m, 0, 0, 0, true, true, true, { wall, roof, leaf });
  trim(m);
  // Warm light reflected from the two windows onto the shaded front.
  for (const x of [-12, 10]) {
    halo(m, x, 18, 23, 48, blend(0, 0xb64c14, heat * heat));
  }
  for (const [x, z] of [
    [59, 12],
    [68, 23],
    [79, 35],
    [65, 8],
    [-44, 32],
  ] as const) {
    shadow(m, x, z, 36);
    m.solid.push([x, 10, z, 4, 16, 4, 0x563526]);
    m.trees.push([x, 21, z, 9, 12, 10, blend(0x486294, 0x6282bc, frost), 0, x]);
  }
  const strength = MathUtils.smoothstep(1 - day, 0, 0.4);
  lantern(m, -21, 39, strength);
  lantern(m, 34, -23, strength);
  for (const x of [-11, 5]) {
    m.trees.push([x, 13, 91, 15, 17, 15, blend(0x775574, 0x698acc, frost), 0, x]);
  }
  // Insulated pipes between the side wall and the pump.
  for (const y of [6, 8]) {
    m.solid.push([32, y, 19, 17, 1, 1, 0x566082], [40, y, 23, 1, 1, 9, 0x566082]);
  }
  shadow(m, 40, 30, 28);
  m.solid.push(
    [40, 3, 30, 15, 2, 8, 0x42425a],
    [40, 8.5, 30, 13, 9, 6, 0xc4d4e5],
    [40, 13.3, 30, 14, 0.8, 7, 0xe6f4ff],
    [44.5, 9, 33.3, 2, 5, 0.6, 0x2d3b5b],
  );
  for (let i = 0; i < 4; i++) {
    m.solid.push([44.5, 7 + i, 33.7, 1.7, 0.3, 0.5, 0x9badcf]);
  }
  const glow = blend(0x233555, 0x00ffff, Math.min(1, pumpW / 250));
  m.lit.push([44.5, 11, 33.7, 1.8, 0.8, 0.5, glow]);
  halo(m, 44.5, 11, 34, 9, pumpW ? 0x00cce9 : 0);
  // The service cable runs under the verge to the roadside meter.
  m.solid.push(
    [54, 8, 33, 8, 12, 7, 0x808dab],
    [54, 14, 33, 9, 1, 8, 0xd1e8ff],
    [54, 8, 36.6, 6, 9, 0.5, 0x334363],
  );
  shadow(m, 54, 33, 23);
  for (const sign of [-1, 1]) {
    m.lit.push([54, 8 + sign * 1.25, 37, 1, 3.8, 0.6, 0xffcd38, 0, 0, -0.5]);
  }
  m.lit.push([54, 8, 37, 2.6, 1, 0.6, 0xffcd38]);
  halo(m, 54, 8, 37, 10, 0xff9421);
  return { m, sunlight: 0.36 + day * 0.96 };
}
