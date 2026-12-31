// SPDX-FileCopyrightText: 2026 Kilovista contributors
// SPDX-License-Identifier: Apache-2.0

import {
  BoxGeometry,
  BufferGeometry,
  Float32BufferAttribute,
  TubeGeometry,
  CubicBezierCurve3,
  Vector3,
  DoubleSide,
  AdditiveBlending,
  PlaneGeometry,
} from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { mergeAndDispose } from '../scene-geometry';

type Point = [number, number, number];
export function patch(cols: number, rows: number, point: (u: number, v: number) => Point) {
  const positions: number[] = [],
    indices: number[] = [],
    uv: number[] = [];
  for (let j = 0; j <= rows; j++) {
    for (let i = 0; i <= cols; i++) {
      const a = j * (cols + 1) + i,
        b = a + cols + 1;
      positions.push(...point(i / cols, j / rows));
      uv.push(i / cols, j / rows);
      if (i < cols && j < rows) {
        indices.push(a, b, a + 1, b, b + 1, a + 1);
      }
    }
  }
  const geo = new BufferGeometry();
  geo.setAttribute('position', new Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new Float32BufferAttribute(uv, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}
// Horizontal rings follow the wheel arches, bonnet, pillars and crown.
type Section = [height: number, halfWidth: number, rear: number, nose: number, radius: number];
const sections: Section[] = [
  [2, 7, -10, 14, 2],
  [2.5, 8.5, -11, 15.7, 2.6],
  [3.3, 8.65, -11.5, 16.3, 3],
  [5, 9, -12, 16.5, 3],
  [7, 9, -12, 16.4, 3.3],
  [8, 8.9, -12, 16, 3.4],
  [8.65, 8.7, -11, 15, 3.6],
  [9.2, 8.5, -10.5, 12, 3],
  [9.7, 8.25, -10, 8.4, 1.3],
  [10, 8.1, -9.6, 8, 1],
  [13.8, 6.2, -8.1, 1.8, 1],
  [14.15, 6.12, -7.8, 1, 1.2],
  [14.45, 5.9, -7.5, 0.3, 1.5],
  [14.65, 5, -7, -0.5, 2],
  [14.75, 3, -7, -2, 2],
  [14.8, 0.01, -4, -3.99, 0.004],
];
function shell(far: boolean) {
  const body = patch(far ? 16 : 40, sections.length - 1, (u, v) => {
    const [y, w, rear, nose, r] = sections[Math.round(v * (sections.length - 1))]!;
    const i = Math.round(u * 40),
      corner = Math.min(3, Math.floor(i / 10)),
      k = i - corner * 10;
    const a = ((corner + Math.min(1, k / 5)) * Math.PI) / 2;
    const x = (corner === 0 || corner === 3 ? 1 : -1) * (w - r) + r * Math.cos(a);
    const z = (corner < 2 ? nose - r : rear + r) + r * Math.sin(a);
    const f = Math.max(0, k - 5) / 5;
    const px = corner % 2 ? x : x * (1 - 2 * f);
    const pz = corner % 2 ? z + (corner === 1 ? -1 : 1) * f * (nose - rear - 2 * r) : z;
    const flare = Math.exp(-((pz - 11) ** 2) / 14) + 0.6 * Math.exp(-((pz + 7) ** 2) / 14);
    const arch = flare * Math.max(0, 1 - Math.abs(y - 6) / 5) * 0.24;
    return [px * (1 + arch / 9), y - Math.max(0, y - 12) * 0.15 - 0.18 * (px / w) ** 2, pz];
  });
  const glass = patch(far ? 6 : 24, far ? 3 : 12, (u, v) => {
    const t = u * 2 - 1;
    const f = v + Math.pow(t, 16) * 0.052 * (1 - 2 * v);
    return [t * (7.25 - f * 1.68), 10 + 3.75 * f, 8.84 - 6.38 * f - 0.39 * t * t];
  });
  const sides = [-1, 1];
  const windows = mergeAndDispose(
    sides.map((s) =>
      patch(far ? 3 : 10, far ? 2 : 6, (u, v) => [
        s * (8.28 - v * 1.6),
        10 + v * 3.48,
        -7.2 + v * 1.6 + u * (13.9 - 7.5 * v),
      ]),
    ),
  );
  function box(x: number, y: number, z: number, w: number, h: number, d: number, r: number) {
    if (far) {
      return new BoxGeometry(w, h, d).translate(x, y, z);
    }
    return new RoundedBoxGeometry(w, h, d, 2, r).translate(x, y, z);
  }
  const tires = carTires(far);
  const mirrors = mergeAndDispose(
    sides.map((s) => box(9.55 * s, 10.25, 5.4, 2.5, 1.55, 1.6, 0.72)),
  );
  const lamps = mergeAndDispose(
    sides.map((s) =>
      patch(far ? 4 : 16, far ? 2 : 6, (u, v) => {
        const t = u + 0.07 * (1 - 2 * u) * Math.pow(2 * v - 1, 6);
        return [s * (4.12 + 3.6 * t), 7.31 + 1.42 * v + 0.65 * t, 16.59 - 0.89 * t ** 3 - 0.67 * v];
      }),
    ),
  );
  const intake = box(0, 4.24, 16.46, 10, 0.94, 0.5, 0.25);
  const lip = intake.getAttribute('position');
  for (let i = 0; i < lip.count; i++) {
    lip.setX(i, lip.getX(i) * (1 - (lip.getY(i) - 4.24) * 0.16));
  }
  const grille = mergeAndDispose([box(0, 7.41, 16.54, 8.7, 0.67, 0.24, 0.12), intake]);
  return { body, mirrors, glass, windows, tires, lamps, grille };
}
export function carTires(far = false) {
  function tire(x: number, z: number) {
    const shape = far ? new BoxGeometry(2.6, 5.1, 5) : new RoundedBoxGeometry(2.6, 5.1, 5, 2, 0.85);
    return shape.translate(x, 3.35, z);
  }
  return mergeAndDispose([-7.85, 7.85].flatMap((x) => [tire(x, 12.4), tire(x, -8)]));
}

export function charger(far = false, wall = false) {
  const lead = new TubeGeometry(
    wall
      ? new CubicBezierCurve3(
          new Vector3(-8, 7, 5),
          new Vector3(-12, 1, 7),
          new Vector3(-14, 4, 0),
          new Vector3(-16, 14, -4),
        )
      : new CubicBezierCurve3(
          new Vector3(8, 7, 5),
          new Vector3(10, 2.4, 6),
          new Vector3(15, 2.8, 6),
          new Vector3(15, 7, 2),
        ),
    far ? 6 : 20,
    0.41,
    far ? 4 : 8,
    false,
  );
  const post = new RoundedBoxGeometry(4.2, 12.6, 4, 2, 0.65).translate(16.9, 7.9, 0);
  const screen = new RoundedBoxGeometry(2, 2.3, 0.25, 2, 0.12).translate(16.9, 11.3, 2);
  return { lead, post, screen };
}

export function hatchback(far = false, wall = false) {
  const glow = mergeAndDispose([
    new PlaneGeometry(7, 7).translate(16.9, 11.7, 2.5),
    ...[-1, 1].map((s) => new PlaneGeometry(9, 7).translate(6 * s, 9, 18)),
  ]);
  const shadow = new PlaneGeometry(33, 44).rotateX(-Math.PI / 2).translate(0, 1.1, 7);
  return {
    ...shell(far),
    ...charger(far, wall),
    glow,
    shadow,
  };
}

const shades = {
  body: 'paint',
  mirrors: 'paint',
  glass: 'vec3(.004,.016,.045)+.008*(1.-v.y)',
  windows: 'vec3(.006,.012,.034)',
  tires: 'vec3(.003,.005,.014)',
  lamps: 'length(tint)<.001?vec3(.18,.24,.34):mix(vec3(0.,.9,1.),vec3(1.),smoothstep(.0,.17,edge))',
  grille: 'vec3(.004,.008,.018)',
  lead: 'vec3(.0,.79,.92)',
  post: 'vec3(.004,.014,.032)*light',
  screen: 'vec3(.1,1.,1.)',
  glow: 'vec3(0.,.83,1.)',
  shadow: 'vec3(.001,.002,.009)',
};
export function finish(key: keyof typeof shades, warm: number) {
  const soft = key === 'glow' || key === 'shadow';
  const opacity =
    key === 'glow' ? 'fade*0.44' : key === 'shadow' ? 'smoothstep(0.,.87,fade)*.91' : '1.';
  return {
    side: DoubleSide,
    transparent: soft,
    depthWrite: !soft,
    ...(key === 'glow' ? { blending: AdditiveBlending } : {}),
    uniforms: { warm: { value: warm } },
    vertexShader: `
      varying vec3 n,tint,pos;
      varying vec2 v;
      void main(){
        pos=position;
        n=normal;
        v=uv;
        tint=instanceColor;
        gl_Position=projectionMatrix*modelViewMatrix*instanceMatrix*vec4(position,1.);
      }`,
    fragmentShader: `
      varying vec3 n,tint,pos;
      varying vec2 v;
      uniform float warm;
      void main(){
        vec3 N=normalize(n);
        float light=(.3+.67*max(0.,N.y)+.06*N.x)*mix(.77,1.,warm);
        vec3 roof=vec3(.11,.087,.07)*smoothstep(12.,14.7,pos.y)*smoothstep(-2.,8.,-pos.z);
        float sky=pow(max(0.,dot(N,normalize(vec3(.48,.8,.2)))),9.);
        float lamp=pow(max(0.,dot(N,normalize(vec3(-.72,.68,0.)))),8.);
        vec3 paint=tint*light+roof+vec3(.045,.055,.07)*sky+vec3(.63,.32,.11)*(.76+.24*warm)*lamp;
        float rim=smoothstep(3.8,6.2,abs(pos.x))*smoothstep(12.9,14.4,pos.y);
        float wing=smoothstep(6.7,8.5,abs(pos.x))*smoothstep(8.,13.,pos.z);
        paint+=vec3(.53,.32,.13)*(rim+wing*.12)*(.27+.18*(1.-warm));
        float edge=min(min(v.x,1.-v.x),min(v.y,1.-v.y));
        float fade=1.-smoothstep(.12,1.,length(v*2.-1.));
        gl_FragColor=vec4(${shades[key]},${opacity});
        #include <colorspace_fragment>
      }`,
  } as const;
}
