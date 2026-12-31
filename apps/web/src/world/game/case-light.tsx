// SPDX-FileCopyrightText: 2026 Kilovista contributors
// SPDX-License-Identifier: Apache-2.0

import { useLayoutEffect, useMemo } from 'react';
import { useThree } from '@react-three/fiber';
import { useDisplay, interpolate } from '../display-clock';
import { Color } from 'three';

export const foliage = `
 varying vec3 tint;
 varying vec3 surface;
 uniform float sunlight;
 void main(){
   vec3 normal=normalize(cross(dFdx(surface),dFdy(surface)));
   float key=clamp(dot(normal,normalize(vec3(.78,1.,-.14))),0.,1.);
   float sky=max(normal.y,0.);
   float warm=smoothstep(.35,1.3,sunlight);
   vec3 shade=mix(vec3(.001,.001,.012),vec3(.055,.007,.033),warm);
   vec3 sun=mix(vec3(.0,.012,.05),vec3(.19,.059,.022),warm);
   vec3 color=mix(shade,tint,.12+.52*sky)+tint*key*.56+sun*key*key;
   gl_FragColor=vec4(color,1.);
   #include <colorspace_fragment>
 }`;

const warm = new Color(0x716373);
const cool = new Color(0x0b1021);

export function Path({ night, step, next }: { night: number; step: number; next: number }) {
  const uniforms = useMemo(() => ({ stone: { value: new Color() } }), []);
  const invalidate = useThree((state) => state.invalidate);
  useLayoutEffect(() => {
    uniforms.stone.value.lerpColors(warm, cool, night);
    invalidate();
  }, [night, uniforms, invalidate]);
  useDisplay((position) => {
    uniforms.stone.value.lerpColors(warm, cool, interpolate(night, next, position - step));
    invalidate();
  });
  return (
    <group rotation-y={Math.PI / 4}>
      <mesh position={[12, 2.1, 43]} rotation-x={-Math.PI / 2} renderOrder={-3}>
        <planeGeometry args={[420, 160]} />
        <shaderMaterial
          transparent
          depthWrite={false}
          uniforms={uniforms}
          vertexShader={`varying vec2 p;
 void main(){p=position.xy;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`}
          fragmentShader={`varying vec2 p;uniform vec3 stone;
 void main(){
 vec2 d=abs(p)-vec2(107.,-4.);
 float edge=length(max(d,0.))-71.;
 vec2 grout=smoothstep(.46,.51,abs(fract(p/22.)-.5));
 gl_FragColor=vec4(stone*(1.-.21*max(grout.x,grout.y)),1.-smoothstep(-10.,16.,edge));
 #include <colorspace_fragment>
 }`}
        />
      </mesh>
    </group>
  );
}
