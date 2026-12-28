// SPDX-FileCopyrightText: 2026 Kilovista contributors
// SPDX-License-Identifier: Apache-2.0

import { Color } from 'three';
import { halo, shadow, type Model } from './Model';

export function blend(a: number, b: number, t: number) {
  return new Color(a).lerp(new Color(b), t).getHex();
}

export function lantern(m: Model, x: number, z: number, strength: number) {
  shadow(m, x, z, 9);
  m.solid.push(
    [x, 18, z, 1.2, 33, 1.2, 0x30304a],
    [x, 3, z, 3, 3, 3, 0x222436],
    [x, 36, z, 5.7, 1, 5.7, 0x575778],
  );
  m.lit.push([x, 34, z, 5.2, 3.4, 5.2, blend(0x64748b, 0xfff8d3, strength)]);
  m.pools.push([x, 2.7, z, 73, 73, 1, blend(0, 0xff9c53, strength), -Math.PI / 2]);
  halo(m, x, 34, z, 27, blend(0, 0xff9556, strength));
  halo(m, x, 34, z, 13, blend(0, 0xffb779, strength));
}
