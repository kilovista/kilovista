// SPDX-FileCopyrightText: 2026 Kilovista contributors
// SPDX-License-Identifier: Apache-2.0

import { cabinet } from './WorldEquipment';
import { tower } from './game/buildings';
import { grove, lamp, river, strip, terrain } from './game/landscape';
export const bays = [-40, 0, 40];
import type { seasonalLight } from './world-light';

export const connection = [
  {
    points: [
      [-145, 172],
      [143, 172],
      [143, 24],
      [80, 24],
    ],
  },
] as const;

export function blockModel(light: ReturnType<typeof seasonalLight>) {
  const { m, colors } = terrain(light);
  river(m, 256);
  for (let i = 0; i < 16; i++) {
    const k = i * 62 - 530;
    grove(m, [-220, k], colors, i + 20);
    grove(m, [k, -229], colors, i);
  }
  for (let i = 0; i < 6; i++) {
    grove(m, [258 + i * 12, -180 + i * 43], colors, i + 35);
  }
  strip(m, [-142, -500], [-142, 195], 54, 1.3, 0x9392a4);
  strip(m, [-142, -500], [-142, 195], 46, 1.9, 0x424964);
  strip(m, [-150, 172], [355, 172], 54, 1.5, 0x9392a4);
  strip(m, [-150, 172], [355, 172], 46, 2, 0x424964);
  strip(m, [143, -400], [143, 172], 48, 1.4, 0x878b9c);
  strip(m, [143, -400], [143, 172], 41, 1.9, 0x424964);
  for (const x of [-111, 112]) {
    for (const z of [-183, -53, 137]) {
      lamp(m, x, z);
    }
  }
  tower(m, [0, 0], 12);
  cabinet(m, [108, 24], 38, 36);
  cabinet(m, [-90, 66], 34, 24, true);
  m.solid.push(
    [0, 2, 107, 148, 4, 91, 0x777e95],
    [0, 20, 73, 137, 37, 11, 0x252842],
    [0, 42, 96, 144, 6, 62, 0xa7b0ce],
    [0, 46, 96, 140, 2, 58, 0x566384],
  );
  for (const x of [-60, -20, 20, 60]) {
    m.solid.push([x, 21, 119, 5, 39, 5, 0xaab8cf]);
  }
  return m;
}
