// SPDX-FileCopyrightText: 2026 Kilovista contributors
// SPDX-License-Identifier: Apache-2.0

import { useFrame } from '@react-three/fiber';
import { useRef } from 'react';
import { AdditiveBlending, type Group } from 'three';
import { sites, type Point } from './game/district-layout';
import { halo, model, shadow, type Model } from './game/Model';
import type { WorldMood, WorldSite } from './world-mood';

function bolt(m: Model, x: number, y: number, z: number) {
  for (const sign of [-1, 1]) {
    m.lit.push([x, y + sign * 6, z, 1, 17, 5, 0xffdc27, -0.49]);
  }
  m.lit.push([x, y, z, 1, 4, 12, 0xffdc27]);
  halo(m, x, y, z, 36, 0xe68c14);
}

export function cabinet(m: Model, [x, z]: Point, w: number, h: number, vent = false) {
  shadow(m, x, z, w * 3);
  m.solid.push(
    [x, 4, z, w + 18, 6, w + 16, 0x505872],
    [x, h / 2 + 6, z, w, h, w * 0.9, 0x8892ac],
    [x, h + 7, z, w + 4, 4, w * 0.9 + 4, 0xc0c9df],
    [x, h + 9, z, w - 9, 1, w * 0.9 - 8, 0x8390ab],
    [x + w / 2, 6 + h / 2, z, 2, h - 4, w * 0.8, 0x525b78],
  );
  for (let i = -3; i <= 3; i++) {
    m.solid.push([x + (i * w) / 8, h / 2 + 5, z + w * 0.45, 1.2, h - 4, 2, 0x68728c]);
    if (vent) {
      m.solid.push([x + w / 2 + 1, h / 2 + 6 + i * 3, z, 2, 1.7, w * 0.6, 0x263454]);
    }
  }
  if (!vent) {
    bolt(m, x + w / 2 + 1.6, h / 2 + 6, z);
  }
}

function battery(m: Model, x: number, z: number) {
  shadow(m, x, z, 120, 165);
  m.solid.push(
    [x, 25, z, 42, 45, 88, 0x8c99af],
    [x, 49, z, 44, 4, 89, 0xc3def8],
    [x + 22, 25, z, 2, 32, 63, 0x12374b],
  );
  for (let i = -5; i <= 5; i++) {
    m.solid.push([x, 51, z + i * 7, 41, 1.5, 2, 0x8898ae]);
  }
}

export function batteryLevel(charge = 100) {
  if (charge === 0) {
    return 0;
  }
  if (charge === 100) {
    return 3;
  }
  return charge < 50 ? 1 : 2;
}

export function batteryDisplays(
  equipment: WorldMood['equipment'],
  a: number,
  b: number,
  station: number,
) {
  const m = model();
  for (const id of ['A', 'B'] as const) {
    if (equipment.includes(`B${id}`)) {
      const [x, z] = sites[id];
      display(m, x, z - (equipment.includes(`T${id}`) ? 115 : 86), id === 'A' ? a : b);
    }
  }
  if (equipment.includes('BS')) {
    const [x, z] = sites.SUBSTATION;
    display(m, x + 148, z - 47, station);
  }
  return m;
}

function display(m: Model, x: number, z: number, bars: number) {
  const frame = bars ? 0x00fff7 : 0xb57524;
  for (const sign of [-1, 1]) {
    m.lit.push(
      [x + 24, 25 + sign * 11, z, 2, 3, 42, frame],
      [x + 24, 25, z + sign * 20, 2, 22, 3, frame],
    );
  }
  for (let i = 1; i > 1 - bars; i--) {
    m.lit.push([x + 24, 25, z + i * 10, 2, 13, 6, 0x38ffbb]);
  }
  m.lit.push(
    [x + 24, 25, z - 24, 2, 9, 5, frame],
    [x, 39, z + 45, 37, 4, 2, bars ? 0x39ff96 : frame],
  );
  if (bars) {
    halo(m, x + 25, 25, z, 63, 0x00abc5);
  }
}

function sparkle(m: Model, x: number, y: number, z: number) {
  for (const turn of [0, Math.PI / 2]) {
    m.lit.push([x, y, z, 3, 20, 2, 0xfff9cd, -0.56, Math.PI / 4, turn]);
  }
  halo(m, x, y, z, 45, 0xffcf53);
}

function mast(m: Model, x: number, z: number) {
  m.solid.push([x, 45, z, 5, 89, 5, 0x8b9bca], [x, 12, z, 19, 23, 19, 0x5c6781]);
  for (let i = 0; i < 24; i++) {
    const a = (i * Math.PI) / 12;
    m.lit.push([x + 16 * Math.sin(a), 81, z + 16 * Math.cos(a), 5, 4, 4, 0x00ffff, 0, a]);
  }
  halo(m, x, 81, z, 59, 0x00b2c9);
}

export function equipmentParts({ equipment, added }: WorldMood) {
  const m = model();
  const [sx, sz] = sites.SUBSTATION;
  m.solid.push([sx + 23, 2, sz, 193, 4, 123, 0x727893]);
  cabinet(m, sites.SUBSTATION, 86, 75);
  cabinet(m, [sx + 86, sz - 24], 54, 51, true);
  cabinet(m, [sites.BLOCK[0] + 93, sites.BLOCK[1]], 38, 34);
  if (equipment.includes('BS')) {
    battery(m, sx + 148, sz - 47);
    if (added.includes('BS')) {
      sparkle(m, sx + 148, 73, sz - 47);
    }
  }
  estateEquipment(m, 'A', { equipment, added });
  estateEquipment(m, 'B', { equipment, added });
  return m;
}

function estateEquipment(
  m: Model,
  id: 'A' | 'B',
  { equipment, added }: Pick<WorldMood, 'equipment' | 'added'>,
) {
  const [x, z] = sites[id];
  const big = equipment.includes(`T${id}`);
  cabinet(m, sites[id], big ? 66 : 48, big ? 61 : 45);
  if (big) {
    cabinet(m, [x + 57, z - 34], 39, 39, true);
  }
  if (equipment.includes(`B${id}`)) {
    battery(m, x, z - (big ? 115 : 86));
  }
  if (equipment.includes(`C${id}`)) {
    mast(m, x + 14, z + 82);
  }
  markAdditions(m, id, added, big);
}

function markAdditions(m: Model, id: 'A' | 'B', added: WorldMood['added'], big: boolean) {
  const [x, z] = sites[id];
  if (added.includes(`B${id}`)) {
    sparkle(m, x + 32, 54, z - (big ? 147 : 122));
  }
  if (added.includes(`C${id}`)) {
    sparkle(m, x + 14, 105, z + 82);
  }
  if (added.includes(`T${id}`)) {
    sparkle(m, x + 74, 73, z - 43);
  }
}

export function SiteAlarm({
  site,
  motion,
  tint,
}: {
  tint?: number;
  site: WorldSite;
  motion: boolean;
}) {
  const ref = useRef<Group>(null);
  const [x, z] = sites[site];
  const radius = site === 'BLOCK' ? 124 : site === 'SUBSTATION' ? 99 : 63;
  useFrame(({ clock, invalidate }) => {
    ref.current?.scale.setScalar(motion ? 1 + 0.07 * Math.sin(clock.elapsedTime * 4) : 1);
    if (motion) {
      invalidate();
    }
  });
  return (
    <group ref={ref} position={[x, 8, z]} rotation={[-Math.PI / 2, 0, 0]}>
      {[radius, radius + 20].map((r) => (
        <group key={r}>
          {[2, 6, 12, 20].map((w) => (
            <mesh key={w} renderOrder={3}>
              <ringGeometry args={[r - w, r + w, 80]} />
              <meshBasicMaterial
                color={tint ?? (w === 2 ? 0xff7074 : 0xff0022)}
                opacity={2 / w}
                transparent
                depthWrite={false}
                blending={AdditiveBlending}
                toneMapped={false}
              />
            </mesh>
          ))}
        </group>
      ))}
    </group>
  );
}
