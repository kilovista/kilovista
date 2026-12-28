// SPDX-FileCopyrightText: 2026 Kilovista contributors
// SPDX-License-Identifier: Apache-2.0

import { Color } from 'three';
import { ground, routes, type Point } from './district-layout';
import { halo, model, shadow, type Model } from './Model';
import type { seasonalLight } from '../world-light';

export function strip(m: Model, [x, z]: Point, [u, v]: Point, w: number, y: number, color: number) {
  const yaw = Math.atan2(z - v, u - x);
  m.solid.push([
    (x + u) / 2,
    y,
    (z + v) / 2,
    Math.hypot(u - x, v - z) + w * 0.5,
    0.4,
    w,
    color,
    0,
    yaw,
  ]);
}

function streets(m: Model, lightsOn: boolean) {
  for (const { points } of routes.slice(0, 2)) {
    points.slice(1).forEach((end, i) => {
      strip(m, points[i]!, end, 45, 1.5, 0x848698);
      strip(m, points[i]!, end, 39, 1.96, 0x424964);
    });
  }
  strip(m, ground(202, 502), ground(641, 763), 38, 1.4, 0x737991);
  strip(m, ground(202, 502), ground(641, 763), 33, 1.9, 0x414a65);
  const lamps: Point[] = [
    [267, 470],
    [563, 374],
    [753, 347],
    [964, 159],
    [374, 250],
    [334, 593],
    [754, 703],
    [989, 580],
    [528, 707],
    [933, 365],
    [599, 48],
  ];
  for (const p of lamps) {
    const [x, z] = ground(...p);
    lamp(m, x, z, lightsOn);
  }
}

export function lamp(m: Model, x: number, z: number, lightsOn = true) {
  m.solid.push(
    [x, 35, z, 2.7, 66, 2.7, 0x373450],
    [x, 4, z, 6, 6, 6, 0x282938],
    [x, 70.5, z, 11, 2, 11, 0x686888],
  );
  if (!lightsOn) {
    m.solid.push([x, 66, z, 10, 7, 10, 0xb4cce1]);
    return;
  }
  m.lit.push([x, 66, z, 10, 7, 10, 0xffefb8]);
  m.pools.push([x, 2.8, z, 187, 190, 1, 0xff9944, -Math.PI / 2]);
  halo(m, x, 65, z, 77, 0xab531b);
  halo(m, x, 65, z, 33, 0xffb565);
}

export function river(m: Model, bank = 563, water = 0x06427a, ripple = 0x104d87) {
  const start = ground(-600, bank),
    end = ground(1600, bank + 594);
  const yaw = Math.atan2(start[1] - end[1], end[0] - start[0]);
  const dx = Math.sin(yaw),
    dz = Math.cos(yaw);
  m.solid.push([
    (start[0] + end[0]) / 2 + dx * 600,
    0.6,
    (start[1] + end[1]) / 2 + dz * 600,
    3600,
    1,
    1200,
    water,
    0,
    yaw,
  ]);
  for (let i = 0; i < 60; i++) {
    const [x, z] = ground(i * 36 - 600, bank + i * 9.72);
    m.solid.push([x, 5, z, 39, 12 + Math.sin(i) * 2, 22, 0x606b83, 0, yaw]);
    for (let j = 0; j < 12; j++) {
      const offset = 30 + ((i * 97 + j * 41) % 470);
      m.solid.push([x + dx * offset, 1.3, z + dz * offset, 29, 0.2, 3, ripple, 0, yaw + 0.16]);
    }
  }
}

const groves: Point[] = [
  [-12, 110],
  [90, 127],
  [184, 123],
  [302, 94],
  [403, 74],
  [509, 38],
  [615, 38],
  [708, 13],
  [807, 41],
  [908, 79],
  [993, 65],
  [1065, 135],
  [1086, 248],
  [1078, 285],
  [1089, 381],
  [257, 226],
  [329, 212],
  [431, 170],
  [533, 129],
  [623, 51],
  [19, 218],
  [-42, 335],
  [-23, 406],
  [72, 4],
  [283, -19],
  [833, -32],
  [269, 340],
  [362, 356],
  [450, 365],
  [334, 401],
  [942, 402],
  [884, 422],
  [381, 335],
  [347, 377],
  [280, 587],
  [7, 485],
  [51, 563],
  [2, 645],
  [287, 663],
  [392, 701],
  [495, 836],
  [637, 844],
  [761, 857],
  [905, 813],
  [1001, 733],
  [1090, 636],
  [1212, 878],
  [1090, 771],
  [1092, 637],
  [1139, 494],
  [1211, 298],
  [1174, 106],
  [872, 923],
  [948, 1011],
  [473, 865],
  [399, 859],
  [1083, 536],
  [1180, 389],
  [1140, 716],
];

export function grove(m: Model, [cx, cz]: Point, colors: number[], seed: number, scale = 1) {
  let state = (seed + 1) * 137;
  function random() {
    state = (state * 16807) % 2147483647;
    return state / 2147483647;
  }
  for (let i = 0; i < 5; i++) {
    const theta = i * 2.4 + seed;
    const [dx, dz] = ground(518 + Math.cos(theta) * i * 15, 388 + Math.sin(theta) * i * 10);
    const x = cx + dx * scale,
      z = cz + dz * scale;
    const r = (16 + random() * 19) * scale;
    const tint = colors[Math.floor(random() * colors.length)]!;
    shadow(m, x, z, r * 4);
    m.solid.push([x, r * 0.72, z, 5, r * 1.5, 5, 0x482f26]);
    m.trees.push([x, r * 1.85, z, r, r * 1.24, r * 0.94, tint, 0.1, theta, 0.12]);
  }
}

export function terrain({ palette }: ReturnType<typeof seasonalLight>) {
  const m = model();
  m.solid.push([0, -3, 0, 5000, 5, 5000, palette.ground.getHex()]);
  const colors = palette.foliage.map((c) =>
    new Color(0x0d446a).lerp(new Color(c), palette.foliageTint).getHex(),
  );
  return { m, colors };
}

function nearSquare(u: number, v: number) {
  return u >= 250 && u <= 300 && v > 550 && v < 700;
}

export function landscape(light: ReturnType<typeof seasonalLight>, square = false) {
  const { m, colors } = terrain(light);
  const summer = light.season === 'SUMMER';
  groves.forEach(([u, v], i) => {
    // Clear the square and its foreground without changing the other grove seeds.
    if (square && nearSquare(u, v)) {
      return;
    }
    // Leave the substation junction and the southern feeder clear of larger crowns.
    const inset = summer && u > 200 && u < 300 && v > 500 ? 38 : 0;
    const scale = summer && v < 700 ? 1.16 : 1;
    grove(m, ground(u + inset, v), colors, i, scale);
  });
  if (!light.lightsOn) {
    // Stretch shadows away from the key light as the sun drops.
    const length = 2 - light.daylight;
    for (const [x, y, z, r] of m.trees) {
      shadow(m, x - y * 0.34 * length, z + y * 0.1, r * 4 * length, r * 3);
    }
  }
  river(m, 563, light.palette.water, light.palette.ripple);
  streets(m, light.lightsOn);
  return m;
}
