// SPDX-FileCopyrightText: 2026 Kilovista contributors
// SPDX-License-Identifier: Apache-2.0

import type { WorldMood } from '../world-mood';
import { model, halo, shadow, type Model } from './Model';
import { blocks, houseSize, pitch, representatives, sites, square } from './district-layout';

function pane(
  m: Model,
  x: number,
  y: number,
  z: number,
  side: boolean,
  w: number,
  h: number,
  lightsOn: boolean,
) {
  const yaw = side ? Math.PI / 2 : 0;
  m.solid.push([x, y, z, w + 3, h + 3, 1.3, 0x9b7052, 0, yaw]);
  if (!lightsOn) {
    m.solid.push([x, y, z, w, h, 2, side ? 0x486783 : 0x7bbadc, 0, yaw]);
    return;
  }
  m.lit.push([x, y, z, w, h, 2, 0xffdb62, 0, yaw]);
  halo(m, x, y, z, w * 3.1, 0xff9931);
}

export function array(
  m: Model,
  x: number,
  y: number,
  z: number,
  slope: number,
  edge: boolean,
  scale = 1,
) {
  const panel = (u: number, v: number, w: number, d: number, lift: number, color: number) => {
    const up = scale * (v * Math.sin(slope) + lift * Math.cos(slope));
    const forward = scale * (lift * Math.sin(slope) - v * Math.cos(slope));
    m.lit.push([x + u * scale, y + up, z + forward, w * scale, 0.6, d * scale, color, slope]);
  };
  panel(0, 0, edge ? 47 : 44, edge ? 29 : 26, 0, edge ? 0x00ffff : 0x799acb);
  panel(0, 0, 43, 25, 0.5, 0x142e66);
  for (let i = -2; i <= 2; i++) {
    panel(i * 7.2, 0, 0.68, 25, 1, 0x6589c6);
  }
  for (const v of [-4.2, 4.2]) {
    panel(0, v, 43, 0.65, 1, 0x6589c6);
  }
  if (edge) {
    halo(m, x, y + 5, z + 10, 47, 0x009ea6);
  }
}

export function cottage(
  m: Model,
  x: number,
  z: number,
  i: number,
  winter: boolean,
  detail = false,
  lightsOn = true,
  finish?: { wall: number; roof: number; leaf: number },
) {
  const wall = finish?.wall ?? [0xf9dfcd, 0xeedcd9, 0xffe6d3][i % 3]!;
  const roof = finish?.roof ?? (winter ? 0xcadfff : 0x354576);
  shadow(m, x, z, 138);
  m.solid.push(
    [x, 4, z, 50, 6, 43, 0x424158],
    [x, 19, z, 46, 29, 40, wall],
    [x, 32, z, 45, 26, 26, wall, Math.PI / 4],
  );
  for (const sign of [-1, 1]) {
    m.solid.push([
      x,
      41,
      z + sign * 10.75,
      houseSize.x,
      2.3,
      houseSize.z / Math.SQRT2,
      roof,
      (sign * Math.PI) / 4,
    ]);
  }
  pane(m, x - 12, 20, z + 20, false, 9, 12, lightsOn);
  pane(m, x + 10, 20, z + 20, false, 9, 12, lightsOn);
  pane(m, x + 23, 17, z + (i % 2 ? 5 : -5), true, 13, 19, lightsOn);
  for (let j = 0; j < 5; j++) {
    const leaf = finish?.leaf ?? (winter ? 0x627c96 : 0x404f25);
    m.trees.push([x - 30, 8, z + 22 - j * 10, 8, 7 + (j % 3), 8, leaf]);
    if (!detail || j !== 2) {
      m.trees.push([x - 22 + j * 11, 7, z + 32, 7, 5 + (j % 3), 6, leaf]);
    }
  }
}

export function trim(m: Model, chimney = true) {
  for (const x of [-12, 10]) {
    m.solid.push(
      [x, 20, 21.2, 0.8, 12, 1, 0xa36e49],
      [x, 20, 21.2, 9, 0.75, 1, 0xa36e49],
      [x, 13, 22, 12, 1, 3, 0xf5ebdf],
    );
  }
  m.solid.push(
    [0, 14, 20.6, 8, 18, 1.4, 0x633f3b],
    [0, 24, 22, 11, 1, 5, 0x474568],
    [0, 5, 24, 10, 3, 7, 0xa29cb2],
    [0, 3.8, 34, 11, 1, 17, 0xcac1ca],
    [0, 52, 0, 49, 1.4, 2.5, 0x637397],
  );
  if (chimney) {
    m.solid.push([-12, 48, -7, 6, 18, 6, 0x996c5d], [-12, 57, -7, 7, 2, 7, 0x48475c]);
  }
  m.lit.push([2.5, 14, 21.5, 0.9, 0.9, 1, 0xffcb61]);
  for (const sign of [-1, 1]) {
    m.solid.push(
      [24, 40.5, sign * 10.75, 1.3, 2.9, 31, 0x6878a6, (sign * Math.PI) / 4],
      [0, 30, sign * 21.6, 49, 1.3, 1.5, 0x627399],
    );
  }
}

function garden(m: Model, x: number, z: number, i: number) {
  const petals = [0xff6199, 0xfff5dc, 0xffc42c];
  for (let j = 0; j < 5; j++) {
    m.solid.push([x - 18 + j * 7, 13 + (j % 2), z + 34, 5, 5, 5, petals[(i + j) % 3]!]);
  }
}

function neighbourhood(m: Model, id: keyof typeof blocks, mood: WorldMood, lightsOn: boolean) {
  const {
    origin: [x, z],
    columns,
  } = blocks[id];
  const w = pitch.x * columns,
    d = pitch.z * 6;
  const cx = x + (w - pitch.x) / 2,
    cz = z + (d - pitch.z) / 2;
  const lawn = { WINTER: 0x9cb6d5, AUTUMN: 0x354938, SPRING: 0x659849, SUMMER: 0x998e42 };
  m.solid.push(
    [cx, 0.5, cz, w + 39, 1, d + 39, 0x85869b],
    [cx, 1, cz, w + 34, 1, d + 34, 0x39435f],
    [cx, 1.5, cz, w, 1, d, lawn[mood.season]],
  );
  const rows = mood.extraHomes ? 7 : 6;
  for (let i = 1; i < rows; i++) {
    m.solid.push([cx, 2, z - pitch.z / 2 + (i * d) / rows, w, 0.3, 18, 0x525971]);
  }
  const inverter = mood.equipment.includes(id === 'A' ? 'IA' : 'IB');
  representatives(id, mood.panels, mood.extraHomes).forEach(({ x: hx, z: hz, solar }, i) => {
    cottage(m, hx, hz, i, mood.season === 'WINTER', false, lightsOn);
    if (mood.season === 'SPRING' && i % 3 !== 1) {
      garden(m, hx, hz, i);
    }
    if (i === 0 && solar && mood.added.includes(id === 'A' ? 'IA' : 'IB')) {
      m.lit.push(
        [hx, 64, hz, 3, 21, 3, 0xffffdd],
        [hx, 64, hz, 21, 3, 3, 0xffffdd, 0, Math.PI / 4],
      );
      halo(m, hx, 64, hz, 45, 0x00ffff);
    }
    if (solar) {
      array(m, hx, 42.6, hz + 12.4, Math.PI / 4, inverter);
    }
  });
}

export function tower(m: Model, [x, z] = sites.BLOCK, floors = 9, lightsOn = true) {
  shadow(m, x, z, 370);
  m.solid.push(
    [x, 3, z, 166, 6, 155, 0x5c6781],
    [x, 15, z, 125, 24, 118, 0x646e8a],
    [x, 148, z, 137, 264, 126, 0xe3dce2],
    [x, 281, z, 141, 5, 131, 0xd3d9ee],
    [x, 284, z, 132, 2, 122, 0x7887aa],
    [x, 146, z + 63, 37, 258, 1, 0x2d3e60],
  );
  for (let i = 0; i < floors; i++) {
    const y = 34 + i * (252 / floors);
    m.solid.push([x, y, z + 67, 38, 5, 11, 0x73788d]);
    for (const sign of [-1, 1]) {
      pane(m, x + sign * 43, y + 12, z + 63, false, 13, 15, lightsOn);
      m.solid.push([x + 69, y + 11, z + sign * 29, 1, 18, 49, 0x73697a]);
      pane(m, x + 70, y + 11, z + sign * 29, true, 18, 16, lightsOn);
    }
  }
  for (const sign of [-1, 1]) {
    array(m, x, 286, z + sign * 29, 0, false, 2.15);
  }
}

export function buildings(mood: WorldMood, lightsOn = true) {
  const m = model();
  neighbourhood(m, 'A', mood, lightsOn);
  neighbourhood(m, 'B', mood, lightsOn);
  tower(m, sites.BLOCK, 9, lightsOn);
  if (mood.extraHomes) {
    const [x, z] = square.center;
    m.solid.push([x, 1, z, 136, 2, 54, 0x525971]);
    for (const offset of [-63, -21, 21, 63]) {
      m.solid.push([x + offset, 2.1, z, 1.8, 0.2, 48, 0xe3dce2]);
    }
    for (const offset of square.bays) {
      // Extend the small post on each hatchback with an illuminated fast charger head.
      const post = x + offset - 4 + 16.9 * square.scale;
      m.solid.push([post, 22, z, 8, 13, 8, 0xe3dce2]);
      m.lit.push([post, 24, z, 8.5, 5, 8.5, 0x00ffff]);
      halo(m, post, 24, z, 18, 0x00ffff);
    }
  }
  return m;
}

export function reflections(panels: number, exportA: boolean, exportB: boolean, extraHomes = 0) {
  const m = model();
  for (const id of ['A', 'B'] as const) {
    if (!(id === 'A' ? exportA : exportB)) {
      continue;
    }
    representatives(id, panels, extraHomes).forEach(({ x, z, solar }, i) => {
      if (solar) {
        const u = x + ((i * 13) % 29) - 14;
        halo(m, u, 47, z + 10, 24, 0xff892a);
        halo(m, u, 47, z + 10, 8, 0xffe5a1);
      }
    });
  }
  return m;
}
