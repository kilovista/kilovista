// SPDX-FileCopyrightText: 2026 Kilovista contributors
// SPDX-License-Identifier: Apache-2.0

import { model, shadow, type Model } from './Model';

// The trees lose their warm rim as the November evening gives way to moonlight.
export const novemberLeaves = `
  varying vec3 tint;
  varying vec3 surface;
  uniform float sunlight;
  void main(){
    vec3 n=normalize(cross(dFdx(surface),dFdy(surface)));
    float rim=max(0.,dot(n,normalize(vec3(.78,1.,-.14))));
    float sky=max(0.,n.y);
    float warm=smoothstep(.26,.65,sunlight);
    float blue=smoothstep(.035,.115,tint.g);
    vec3 cold=mix(tint*vec3(.39,.48,.69),vec3(.024,.049,.09),blue);
    vec3 leaf=mix(cold,tint,warm)*(.2+.48*sky+rim*.39);
    vec3 edge=mix(vec3(.003,.012,.029),vec3(.065,.017,.007),warm);
    gl_FragColor=vec4(leaf+edge*rim*rim,1.);
    #include <colorspace_fragment>
  }`;

export const bays = [-46, -4, 38];

function sign(m: Model) {
  m.solid.push([0, 31, 5, 17, 9, 2, 0x211c36]);
  m.lit.push([0, 31, 6.1, 16.8, 8.8, 0.4, 0xffbb29], [0, 31, 6.4, 16, 8, 0.35, 0x071c32]);
  const gold = 0xffc33b;
  m.lit.push([0, 29, 6.7, 6, 0.5, 0.3, gold]);
  for (let i = 0; i < 14; i++) {
    const a = ((i + 0.5) * Math.PI) / 14;
    m.lit.push([
      3 * Math.cos(a),
      29 + 4.4 * Math.sin(a),
      6.7,
      1,
      0.51,
      0.3,
      gold,
      0,
      0,
      a - Math.PI / 2,
    ]);
  }
  for (const x of [-1.6, 0, 1.6]) {
    m.lit.push([x, 32.2 - 0.3 * Math.abs(x), 6.7, 0.45, 1.7, 0.3, gold, 0, 0, 0.4]);
  }
}

// Origin at the entrance. The same shop faces the junction on the district map.
export function shop() {
  const m = model();
  shadow(m, 0, -23, 174, 126);
  m.solid.push(
    [0, 4, -25, 108, 5, 59, 0x47405a],
    [0, 20, -25, 105, 32, 57, 0xd18a52],
    [0, 36, -25, 110, 3.8, 62, 0x333656],
    [0, 38, -25, 112, 2, 63, 0x8996c0],
    [0, 39, -25, 106, 1, 58, 0x404f84],
    [30, 49, -34, 12, 22, 10, 0x914932],
    [30, 60, -34, 14, 3, 12, 0x5b586c],
    [30, 61.6, -34, 11, 0.5, 10, 0x232339],
    [0, 15, 4, 15, 22, 1.5, 0x382438],
    [0, 3.6, 7, 20, 3.2, 6, 0xafa0aa],
    [0, 15, 5.5, 0.9, 22, 1, 0x302339],
  );
  for (const side of [-1, 1]) {
    const x = side * 33;
    m.lit.push([side * 3.1, 15, 5, 5.6, 17, 0.4, 0xffcd67]);
    for (const edge of [12, 51]) {
      m.solid.push([side * edge, 20, 4, 2, 32, 2, 0xf6c288]);
    }
    m.solid.push([x, 17, 4, 33, 22, 1, 0x5c332a], [x, 7, 5.4, 34, 2, 4, 0xffdda7]);
    for (const u of [-1, 0, 1]) {
      m.solid.push([x + u * 10, 17, 4.6, 9.3, 18, 0.6, 0x97b1cb]);
    }
    for (let i = -3; i <= 3; i++) {
      const c = i % 2 === 0 ? 0xffe6ba : 0xdb441e;
      m.lit.push([x + 4.8 * i, 27, 7, 4.81, 1, 8.6, c, 0.62]);
      m.solid.push([x + 4.8 * i, 24.1, 10.45, 4.8, 1.6, 1, c]);
    }
  }
  sign(m);
  return m;
}

function flare(m: Model, x: number, y: number, z: number, r: number, c: number) {
  m.glow.push([x + 2, y + 6, z + 8, r, r, 1, c, -0.64, 0.24]);
}

export function lights() {
  const lamps = model(),
    heat = model();
  for (const side of [-1, 1]) {
    const x = 66 * side;
    lamps.lit.push([x, 45, 13, 7, 4, 7, 0xfff8d4]);
    lamps.pools.push([x, 2.7, 13, 76, 105, 1, 0xffa258, -Math.PI / 2]);
    flare(lamps, x, 45, 13, 39, 0xff7537);
    flare(lamps, x, 45, 13, 20, 0xffdf8a);
    for (const dx of [-10, 0, 10]) {
      const u = side * 33 + dx;
      lamps.lit.push([u, 17, 5, 9.3, 18, 0.4, 0xffbf4b]);
      flare(lamps, u, 17, 5, 17, 0x6a450e);
      flare(heat, u, 17, 5, 36, 0xff9f22);
      flare(heat, u, 17, 5, 21, 0xaa6306);
    }
    heat.pools.push([side * 33, 2.7, 6, 63, 58, 1, 0xff7617, -Math.PI / 2]);
  }
  return { lamps, heat };
}

function trees(m: Model) {
  const colors = [0x863e52, 0xbd612e, 0x67335b, 0x963c26, 0xda8838, 0x914034, 0x532c51];
  for (let i = 0; i < 84; i++) {
    const row = i % 2;
    const back = i < 40;
    const x = back ? -125 + (i % 20) * 13 : (i < 62 ? -1 : 1) * (91 + row * 18);
    const z = back ? -78 - 22 * Math.floor(i / 20) : -72 + (i % 22) * 6.5;
    const r = 10 + ((i * 17) % 7);
    const y = 14 + ((i * 19) % 21);
    shadow(m, x, z, r * 4);
    m.solid.push([x, y / 2, z, 5, y, 5, 0x492c28]);
    m.trees.push([x, y, z, r, 1.25 * r, r, colors[(i + Math.floor(i / 5)) % 7]!, 0, i]);
  }
}

export function yard() {
  const m = model();
  m.solid.push(
    [0, -2, 0, 800, 4, 800, 0x414653],
    [0, 0.5, 8, 162, 2, 159, 0xb7acc2],
    [0, 1, 8, 156, 2, 156, 0x626078],
    [0, 1, -22, 155, 2.3, 73, 0xb6a1a0],
    [0, 1.65, 101, 600, 1, 30, 0xabb2ce],
    [0, 1.7, 101, 600, 1.5, 25, 0x576382],
  );
  trees(m);
  for (const x of [-66, 66]) {
    shadow(m, x, 13, 13);
    m.solid.push(
      [x, 23, 13, 2, 44, 2, 0x24243d],
      [x, 4, 13, 4, 4, 4, 0x171831],
      [x, 47.5, 13, 8, 1.5, 8, 0x6a6279],
      [x, 45, 13, 6.9, 4, 6.9, 0xc2bcd2],
    );
  }
  const alert = model(),
    shade = model();
  for (const x of bays) {
    for (const side of [-1, 1]) {
      m.solid.push([x + 3 + side * 16, 2.2, 61, 0.55, 0.3, 46, 0xe5dcf4]);
    }
    m.solid.push([x + 3, 2.2, 84, 32, 0.3, 0.55, 0xe5dcf4]);
    shadow(m, x + 16.9, 62, 13, 20);
    shadow(shade, x, 62, 37, 77);
  }
  for (const x of [-61, 59]) {
    alert.lit.push([x, 2.6, 60, 1, 0.5, 51, 0xffbd36]);
  }
  alert.lit.push([-1, 2.6, 85, 121, 0.5, 1, 0xffbd36]);
  return { m, alert, shade };
}
