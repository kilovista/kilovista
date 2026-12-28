// SPDX-FileCopyrightText: 2026 Kilovista contributors
// SPDX-License-Identifier: Apache-2.0

import { OrthographicCamera, Vector3 } from 'three';
import { cottage, trim } from './buildings';
import { lantern } from './lantern';
import { halo, model, shadow } from './Model';
import { wire } from './bakery-cable';
import { chevrons } from './roof-cable';

export function garden() {
  const m = model();
  m.solid.push(
    [0, 0.9, 0, 600, 1.9, 600, 0x2e483f],
    [0, 2, 51, 600, 0.6, 17, 0xb7bdce],
    [0, 2.2, 51, 600, 0.5, 15, 0x46506b],
    [38, 2.2, 24, 24, 0.6, 40, 0x8c8a9b],
  );
  cottage(m, 0, 0, 0, false, true, true, { wall: 0xffe6d9, roof: 0x354578, leaf: 0x455520 });
  trim(m);
  for (const x of [-12, 10]) {
    halo(m, x, 19, 23, 28, 0x873812);
  }
  // A deep, sheltered porch and the wall box beside the side window.
  m.solid.push(
    [0, 24, 24, 11.8, 1.2, 8, 0x485986, 0.12],
    [0, 5, 26, 11, 1.5, 6, 0xbdb6b8],
    [24, 12, 13, 2.7, 8, 4.4, 0x143457],
    [25.4, 12, 13, 0.4, 6, 3, 0x006a8a],
  );
  for (const x of [-4.7, 4.7]) {
    m.solid.push([x, 14.4, 27, 0.7, 18, 0.8, 0xe7d2be]);
  }
  m.lit.push([25.7, 12, 13, 0.4, 3.8, 1.6, 0x00eeff]);
  halo(m, 26, 12, 13, 14, 0x00caff);
  lantern(m, -21, 39, 1);
  lantern(m, 56, -6, 1);
  return m;
}

export function grove() {
  const m = model();
  const palette = [0xe59427, 0xbf5721, 0x7d3940, 0xc87521, 0xe79e31, 0x9b4726, 0xe49727];
  for (let i = 0; i < 76; i++) {
    const back = i < 40;
    const side = i < 58 ? -1 : 1;
    const x = back ? -120 + (i % 20) * 13 : side * (48 + (i % 3) * 15) + (side > 0 ? 31 : 0);
    const z = back ? -41 - Math.floor(i / 20) * 17 : -29 + Math.floor(((i - 40) % 18) / 3) * 12;
    const y = 16 + ((i * 13) % 17);
    const r = (side > 0 && !back ? 7 : 9) + ((i * 11) % 7);
    shadow(m, x, z, 52);
    m.solid.push([x, y / 2, z, 4, y, 4, 0x593929], [x, 4, z, 4.4, 6, 4.4, 0x301d1a]);
    m.trees.push([x, y, z, r, r * 1.16, r, palette[i % 7]!, 0, i]);
  }
  return m;
}

export function view(wide: boolean) {
  const w = wide ? 132 : 118;
  const h = (w * 570) / 620;
  const camera = new OrthographicCamera(-w / 2, w / 2, h / 2, -h / 2, 1, 700);
  const target = new Vector3(wide ? 13 : 10, wide ? 21 : 18, 7);
  camera.position.set(104, 111, 150).add(target);
  camera.lookAt(target);
  camera.updateMatrixWorld();
  return camera;
}

export const vehicle = {
  x: 37.5,
  y: 1.9,
  z: 22,
  scale: 0.89,
  yaw: 0,
  paint: 0xe1e4ff,
  present: true,
};

// Project the two sockets into a camera-facing ribbon so the chevrons
// stay circular in section even at this steep angle to the driveway.
export function ribbon() {
  const camera = view(false);
  const a = new Vector3(25.9, 12, 13);
  const b = new Vector3(31.7, 9.3, 32.5);
  const centre = a.clone().lerp(b, 0.5);
  const delta = b.sub(a).applyQuaternion(camera.quaternion.clone().invert());
  return {
    centre,
    rotation: camera.quaternion,
    angle: Math.atan2(delta.y, delta.x),
    length: Math.hypot(delta.x, delta.y),
  };
}

export const lead = `
  varying vec2 p;
  uniform float halfLength;
  ${wire}
  ${chevrons}
  void main(){
    float d=length(vec2(max(0.,abs(p.x)-halfLength),p.y));
    vec4 line=wire(1.95*d,abs(arrow)*.46,arrow>0.?amber:cyan);
    if(arrow==0.) line=vec4(.55,.69,.79,.88*(1.-smoothstep(.06,.19,d)));
    float span=halfLength*5.4;
    float centre=abs(mod(offset+span*.5,span)-span*.5);
    float fade=(1.-smoothstep(span*.5-11.,span*.5-8.,centre))*abs(arrow);
    // Keep the next repetition out of the glow beyond the sockets.
    fade*=step(abs(p.x),halfLength);
    gl_FragColor=movingArrows(line,p.x*2.7+halfLength*2.7,abs(p.y)*2.7,span,fade);
    #include <colorspace_fragment>
  }`;
