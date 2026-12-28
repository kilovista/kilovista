// SPDX-FileCopyrightText: 2026 Kilovista contributors
// SPDX-License-Identifier: Apache-2.0

import { Color } from 'three';
import { cabinet } from '../WorldEquipment';
import { seasonalLight } from '../world-light';
import { angle, type Point } from './district-layout';
import { tower } from './buildings';
import { strip } from './landscape';
import { halo, model, shadow, type Model } from './Model';
import type { CarSession } from './case-cars';
import { bayX, bayZ, carScale, depth } from './case-camera';

function ground(x: number, y: number): Point {
  const z = depth(y);
  return [(x + z) * Math.SQRT1_2, (z - x) * Math.SQRT1_2];
}
export const cable = [
  {
    points: [
      ground(165, 332),
      ground(165, 362),
      ground(-222, 362),
      ground(-232, 371),
      ground(-232, 548),
      ground(-222, 557),
      ground(222, 557),
      ground(232, 548),
      ground(232, 371),
      ground(222, 362),
      ground(176, 362),
      ground(176, 332),
    ],
  },
];

export function surroundings(step: number) {
  const m = model();
  const light = seasonalLight('AUTUMN', step);
  const dawn = step >= 68;
  const night = light.moonlight;
  const blend = (warm: number, cold: number) =>
    new Color(warm).lerp(new Color(cold), night).getHex();
  const colors = [blend(0xa86d50, 0x043655), blend(0x864344, 0x180d56), blend(0x6f3449, 0x0d0e44)];
  m.solid.push([0, -3, 0, 3500, 5, 3500, blend(dawn ? 0x484b6d : 0x273b4c, 0x010516)]);
  streetscape(m, colors, night, dawn);
  strip(m, ground(60, 211), ground(660, 0), 54, 1.1, blend(0x9392a4, 0x193773));
  strip(m, ground(60, 211), ground(660, 0), 48, 1.6, blend(0x69617b, 0x071f49));
  paving(m, blend(dawn ? 0x796f98 : 0x53546a, 0x08152a), blend(0x675c6a, 0x0b1627));
  facade(m, night, dawn);
  entrance(m);
  connection(m);
  return { m, light, sunlight: blendStrength(step, night) };
}

// Turn the cabinet door toward the bays while keeping the district model intact.
function connection(m: Model) {
  const box = model();
  cabinet(box, [0, 0], 46, 43);
  const [u, v] = ground(170, 330);
  const yaw = -0.59,
    sin = Math.sin(yaw),
    cos = Math.cos(yaw);
  for (const kind of ['solid', 'lit', 'shade'] as const) {
    for (const [x, y, z, w, h, d, c, rx = 0, ry = 0, rz = 0] of box[kind]) {
      m[kind].push([u + x * cos + z * sin, y, v + z * cos - x * sin, w, h, d, c, rx, ry + yaw, rz]);
    }
  }
  halo(m, u + 25 * cos, 27, v - 25 * sin, 42, 0xff9a0b);
}

function moonTint(color: number, night: number) {
  return new Color(color)
    .multiply(new Color(1 - 0.94 * night, 1 - 0.67 * night, 1 - 0.13 * night))
    .getHex();
}

function facade(m: Model, night: number, dawn: boolean) {
  const block = model();
  tower(block, [0, 0], 12, !dawn);
  // Pavers replace the shared plinth. Recess the tower behind the glass vestibule.
  block.solid.shift();
  const windowTint = new Color(0xffd675).lerp(new Color(0xffb815), night).getHex();
  block.lit = block.lit.map(([x, y, z, w, h, d, c, ...rotation]) => {
    const tint = y < 280 ? windowTint : moonTint(c, night);
    return [x, y, z, w, h, d, tint, ...rotation];
  });
  block.solid = block.solid.map(([x, y, z, w, h, d, c, ...rotation]) => {
    const tint = new Color(moonTint(c, night)).multiplyScalar(1 - night * (y > 280 ? 0.12 : 0.77));
    if (dawn) {
      tint.lerp(new Color(0xc79bc1), 0.24);
    }
    return [x, y, z, w, h, d, tint.getHex(), ...rotation];
  });
  if (dawn) {
    for (const i of [1, 4, 8, 11]) {
      const y = 46 + i * 21;
      block.lit.push(
        [i % 2 ? 43 : -43, y, 64, 13, 15, 2, 0xffdb87],
        [71, y, -29, 2, 16, 18, 0xffd277],
      );
    }
  }
  for (const kind of ['solid', 'lit', 'shade', 'glow'] as const) {
    for (const [x, y, z, w, h, d, ...rest] of block[kind]) {
      m[kind].push([x * 1.05 - 5, y * 1.026, z * 1.05 - 5, w * 1.05, h * 1.026, d * 1.05, ...rest]);
    }
  }
}

function paving(m: Model, asphalt: number, stone: number) {
  const yaw = Math.PI / 4;
  const [x, z] = ground(0, 452);
  m.solid.push(
    [x, 0.5, z, 542, 2, depth(571) - depth(349), stone, 0, yaw],
    [x, 1, z, 530, 2, depth(566) - depth(354), asphalt, 0, yaw],
  );
}

function entrance(m: Model) {
  const yaw = Math.PI / 4;
  const [u, v] = ground(-8, 345);
  m.solid.push([u, 16, v, 91, 30, 24, 0x64414a, 0, yaw], [u, 31, v, 95, 3, 28, 0x927c86, 0, yaw]);
  for (const x of [-32, -11, 11, 32]) {
    const [a, b] = ground(x - 8, 352);
    m.lit.push([a, 16, b, 19, 24, 2, 0xffd473, 0, yaw]);
    halo(m, a, 16, b, 49, 0xd65c12);
    m.pools.push([a, 4, b, 121, 129, 1, 0xb8550f, -Math.PI / 2]);
  }
}

const trees: Point[] = [
  [-296, 121],
  [-229, 97],
  [-221, 44],
  [-175, 105],
  [-124, 58],
  [-96, 112],
  [-151, 34],
  [-296, 189],
  [-229, 201],
  [-147, 234],
  [-185, 214],
  [-139, 165],
  [-287, 263],
  [-215, 287],
  [-183, 259],
  [-261, 319],
  [-292, 287],
  [-308, 438],
  [-308, 512],
  [280, 65],
  [235, 39],
  [211, 105],
  [151, 83],
  [115, 116],
  [151, 158],
  [137, 118],
  [179, 259],
  [233, 265],
  [190, 124],
  [281, 246],
  [260, 282],
  [302, 328],
  [313, 412],
  [311, 504],
  [133, 201],
  [264, 96],
];
function streetscape(m: Model, colors: number[], night: number, dawn: boolean) {
  trees.forEach(([u, v], i) => {
    const [x, z] = ground(u, v);
    const r = 31 + ((i * 17) % 18);
    shadow(m, x, z, r * 3);
    if (dawn) {
      m.shade.push([x - 37, 2.4, z, r * 6, r * 2.7, 1, 0x353557, -Math.PI / 2]);
    }
    m.solid.push([x, r * 0.7, z, 7, r * 1.5, 7, 0x432821]);
    m.trees.push([
      x,
      r * 1.68,
      z,
      r,
      r * 1.12,
      r,
      new Color(colors[i % 3])
        .lerp(new Color(0xbd9ad4), dawn ? Math.max(0, 1 - v / 320) * 0.16 : 0)
        .getHex(),
      0.15,
      i,
      0.1,
    ]);
  });
  for (const side of [-1, 1]) {
    for (const y of [311, 404, 555]) {
      const [x, z] = ground(side * (y === 311 ? 124 : 252), y);
      m.solid.push([x, 32, z, 2.3, 62, 2.3, 0x302b40], [x, 4, z, 8, 6, 8, 0x242437]);
      m.pools.push([x, 3, z, 204, 354, 1, 0xe57d1b, -Math.PI / 2, Math.PI / 4]);
      for (const [w, d] of [
        [12, 5],
        [10, 9],
        [6, 11],
      ] as const) {
        m.lit.push([x, 61, z, w, 10, d, 0xffe6a1, 0, Math.PI / 4]);
        m.solid.push([x, 67, z, w + 1, 2, d + 1, 0x714225, 0, Math.PI / 4]);
      }
      halo(m, x, 61, z, 80, 0xdd6208);
      halo(m, x, 61, z, 39, 0xf48e30);
      m.pools.push([
        x,
        3,
        z,
        114,
        201,
        1,
        new Color(0x542a13).lerp(new Color(0xfb9204), night).getHex(),
        -Math.PI / 2,
      ]);
    }
  }
  for (const side of [-1, 1]) {
    const [x, z] = ground(86 * side, 329);
    m.solid.push(
      [x, 4, z, 58, 8, 27, 0x787284, 0, Math.PI / 4],
      [x, 8, z, 53, 2, 23, 0x414222, 0, Math.PI / 4],
    );
    m.trees.push([x, 24, z - 6, 13, 16, 13, colors[side + 1]!]);
    for (const i of [-1, 0, 1]) {
      const [u, v] = ground(86 * side + i * 17, 331 + i * side * 4);
      m.trees.push([u, 16, v, 12, 12 - 4 * i * side, 12, colors[i + 1]!]);
    }
  }
}

function blendStrength(step: number, night: number) {
  return step >= 68 ? 1.52 : 1.12 - night * 0.8;
}

export function parking(cars: CarSession['cars']) {
  const m = model();
  cars.forEach(({ charging }, i) => {
    const x = bayX(i) / carScale,
      z = bayZ(i) / carScale;
    const stripe = charging ? m.lit : m.solid;
    const line = charging ? 0x00edff : 0xd9d3e2;
    for (const side of [-1, 1]) {
      stripe.push([x + 2 + side * 21, 1.25, z, 1, 0.18, 42, line]);
      stripe.push([x + 2, 1.25, z + side * 21, 42, 0.18, 1, line]);
    }
    shadow(m, x + 16, z, 12, 18);
    if (charging) {
      m.glow.push([x + 16, 12, z + 4, 22, 22, 1, 0x00eefc, -angle]);
      m.pools.push([x + 16, 1.4, z, 32, 31, 1, 0x00bbde, -Math.PI / 2]);
    }
  });
  return m;
}
