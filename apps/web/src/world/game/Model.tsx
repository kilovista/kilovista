// SPDX-FileCopyrightText: 2026 Kilovista contributors
// SPDX-License-Identifier: Apache-2.0

import { useInstanceCapacity } from '../scene-geometry';
import { useThree } from '@react-three/fiber';
import { interpolate, useDisplay } from '../display-clock';
import { useLayoutEffect, useRef, useMemo } from 'react';
import { AdditiveBlending, Color, Object3D, type ShaderMaterial, type InstancedMesh } from 'three';

type Part = readonly [
  x: number,
  y: number,
  z: number,
  w: number,
  h: number,
  d: number,
  color: number,
  pitch?: number,
  yaw?: number,
  roll?: number,
];

export function model() {
  return {
    solid: [] as Part[],
    trees: [] as Part[],
    lit: [] as Part[],
    shade: [] as Part[],
    glow: [] as Part[],
    pools: [] as Part[],
  };
}
export type Model = ReturnType<typeof model>;

const vertexShader = `
  varying vec2 coord;
  varying vec3 tint;
  varying vec3 surface;
  void main(){
    coord=uv*2.-1.;
    tint=instanceColor;
    surface=(instanceMatrix*vec4(position,1.)).xyz;
    gl_Position=projectionMatrix*modelViewMatrix*instanceMatrix*vec4(position,1.);
  }`;

const finish = `
    #include <colorspace_fragment>
  }`;
const shaded =
  `
  varying vec3 tint;
  varying vec3 surface;
  varying vec2 coord;
  uniform float sunlight;
  void main(){
    vec3 n=normalize(cross(dFdx(surface),dFdy(surface)));
    float key=max(0.,dot(n,normalize(vec3(.84,.9,-.24))));
    float sky=max(n.y,0.);
    vec3 fill=vec3(.32,.36,.56)+sky*.25;
    vec3 sun=vec3(.78,.63,.54)*key*sunlight;
    float bounce=mix(.63,1.,smoothstep(-1.,.6,coord.y));
    float grain=fract(sin(dot(floor(surface.xz),vec2(12.99,78.233)))*43758.);
    float grass=mix(.81+.32*grain,1.,step(2.,surface.y));
    gl_FragColor=vec4(tint*(fill+sun)*mix(bounce,1.,sky)*grass,1.);
  ` + finish;

const soft =
  `
  varying vec2 coord;
  varying vec3 tint;
  uniform float emission;
  void main(){
    float r=length(coord);
    float falloff=max(0.,1.-r);
    gl_FragColor=vec4(tint,emission*falloff*falloff);
  ` + finish;

function Shape({ kind, flat }: { kind: keyof Model; flat: boolean }) {
  if (flat) {
    return <planeGeometry />;
  }
  return kind === 'trees' ? <icosahedronGeometry args={[1, 1]} /> : <boxGeometry />;
}

type Transition = {
  step: number;
  sunlight: number;
  next?: Model;
  pulse?: boolean;
  lights?: readonly [number, number];
};

function colorChanges(parts: Part[], next: Part[] | undefined) {
  if (!next) {
    return [];
  }
  return parts.flatMap(([x, y, z, , , , color], i) => {
    const other = next[i];
    return other && other[0] === x && other[1] === y && other[2] === z && other[6] !== color
      ? [{ i, a: new Color(color), b: new Color(other[6]) }]
      : [];
  });
}
function useBatchLight(
  ref: React.RefObject<InstancedMesh | null>,
  kind: keyof Model,
  parts: Part[],
  transition: Transition | undefined,
  sunlight: number,
) {
  const invalidate = useThree((state) => state.invalidate);
  const changes = useMemo(
    () => colorChanges(parts, transition?.next?.[kind]),
    [kind, parts, transition?.next],
  );

  const color = useMemo(() => new Color(), []);
  useLayoutEffect(() => {
    const mesh = ref.current;
    if (!transition?.pulse || !mesh || !['lit', 'glow', 'pools'].includes(kind)) {
      return;
    }
    const material = mesh.material as ShaderMaterial;
    const start = performance.now();
    let frame = 0;
    function lightUp() {
      const progress = Math.min(1, (performance.now() - start) / 1150);
      const boost = 1 + 0.65 * Math.sin(Math.PI * progress);
      if (kind === 'lit') {
        const surface = mesh!.material as import('three').MeshBasicMaterial;
        surface.color.setScalar(boost);
      } else {
        material.uniforms.emission!.value = boost;
      }
      invalidate();
      if (progress < 1) {
        frame = requestAnimationFrame(lightUp);
      }
    }
    lightUp();
    return () => {
      cancelAnimationFrame(frame);
      if (kind === 'lit') {
        (mesh.material as import('three').MeshBasicMaterial).color.setScalar(1);
      } else {
        material.uniforms.emission!.value = 1;
      }
    };
  }, [transition?.pulse, kind, ref, invalidate]);
  useDisplay((position) => {
    const mesh = ref.current;
    if (!transition || !mesh) {
      return;
    }
    const t = Math.max(0, Math.min(1, position - transition.step));
    const light = interpolate(sunlight, transition.sunlight, t);
    const material = mesh.material as ShaderMaterial;
    const lights = transition.lights;
    const strength = lights ? interpolate(lights[0], lights[1], t) : 1;
    if (kind === 'lit') {
      material.opacity = strength;
    } else {
      material.uniforms.sunlight!.value = light;

      if (kind === 'glow' || kind === 'pools') {
        material.uniforms.emission!.value = strength * Math.min(1, 2 - light);
      }
    }
    for (const { a, b, i } of changes) {
      mesh.setColorAt(i, color.lerpColors(a, b, t));
    }
    if (changes.length) {
      mesh.instanceColor!.needsUpdate = true;
    }
    invalidate();
  });
}
function emission(sunlight: number, lights: Transition['lights']) {
  return (lights?.[0] ?? 1) * Math.min(1, 2 - sunlight);
}
function Surface({
  kind,
  flat,
  shadow,
  lights,
  sunlight,
  fragment,
}: {
  kind: keyof Model;
  flat: boolean;
  shadow: boolean;
  lights: Transition['lights'];
  sunlight: number;
  fragment: string | undefined;
}) {
  const ref = useRef<ShaderMaterial>(null);
  const uniforms = useMemo(() => ({ sunlight: { value: 1 }, emission: { value: 1 } }), []);
  const invalidate = useThree((state) => state.invalidate);
  const intensity = shadow ? 1 : emission(sunlight, lights);
  useLayoutEffect(() => {
    const shader = ref.current;
    if (shader) {
      shader.uniforms.sunlight!.value = sunlight;
      shader.uniforms.emission!.value = intensity;
      invalidate();
    }
  }, [invalidate, sunlight, intensity]);
  return kind === 'lit' ? (
    <meshBasicMaterial toneMapped={false} transparent={!!lights} opacity={lights?.[0] ?? 1} />
  ) : (
    <shaderMaterial
      ref={ref}
      uniforms={uniforms}
      vertexShader={vertexShader}
      fragmentShader={fragment ?? (flat ? soft : shaded)}
      transparent={flat}
      depthWrite={!flat}
      {...(flat && !shadow ? { blending: AdditiveBlending } : {})}
    />
  );
}
export function fillInstances(mesh: InstancedMesh, parts: Part[]) {
  const object = new Object3D();
  const tint = new Color();
  parts.forEach(([x, y, z, w, h, d, color, rx = 0, ry = 0, rz = 0], i) => {
    object.position.set(x, y, z);
    object.scale.set(w, h, d);
    object.rotation.set(rx, ry, rz, 'YXZ');
    object.updateMatrix();
    mesh.setMatrixAt(i, object.matrix);
    mesh.setColorAt(i, tint.setHex(color));
  });
  mesh.count = parts.length;
  mesh.instanceMatrix.needsUpdate = true;
  if (mesh.instanceColor) {
    mesh.instanceColor.needsUpdate = true;
  }
}

function Batch(props: Omit<React.ComponentProps<typeof Instances>, 'capacity'>) {
  const capacity = useInstanceCapacity(props.parts.length);
  return capacity ? <Instances key={capacity} {...props} capacity={capacity} /> : null;
}

function Instances({
  capacity,
  transition,
  kind,
  parts,
  sunlight,
  children,
  fragment,
}: {
  capacity: number;
  transition: Transition | undefined;
  kind: keyof Model;
  parts: Part[];
  sunlight: number;
  fragment?: string | undefined;
  children?: React.ReactNode;
}) {
  const ref = useRef<InstancedMesh>(null);
  const invalidate = useThree((state) => state.invalidate);
  useLayoutEffect(() => {
    const mesh = ref.current;
    if (mesh) {
      fillInstances(mesh, parts);
      invalidate();
    }
  }, [parts, invalidate]);
  useBatchLight(ref, kind, parts, transition, sunlight);
  const flat = ['glow', 'pools', 'shade'].includes(kind);
  const shadow = kind === 'shade';
  return (
    <instancedMesh
      ref={ref}
      args={[undefined, undefined, capacity]}
      visible={parts.length > 0}
      frustumCulled={false}
      renderOrder={shadow ? -2 : 0}
    >
      {children ?? <Shape kind={kind} flat={flat} />}
      <Surface {...{ kind, flat, shadow, lights: transition?.lights, sunlight, fragment }} />
    </instancedMesh>
  );
}

export function Batches({
  transition,
  parts,
  sunlight = 1,
  solidGeometry,
  treeShader,
}: {
  transition?: Transition;
  parts: Model;
  sunlight?: number;
  treeShader?: string;
  solidGeometry?: React.ReactNode;
}) {
  return (Object.keys(parts) as (keyof Model)[]).map((kind) => (
    <Batch
      transition={transition}
      fragment={kind === 'trees' ? treeShader : undefined}
      key={kind}
      kind={kind}
      parts={parts[kind]}
      sunlight={sunlight}
    >
      {kind === 'solid' ? solidGeometry : undefined}
    </Batch>
  ));
}

export function shadow(m: Model, x: number, z: number, w: number, d = w) {
  m.shade.push([x, 2.4, z, w, d, 1, 0x030916, -Math.PI / 2]);
}

export function halo(m: Model, x: number, y: number, z: number, size: number, color = 0xff8529) {
  // Place large halos far enough in front of the pane to avoid cutting the glow in half.
  const offset = Math.max(2, Math.min(10, size * 0.28));
  m.glow.push([
    x + offset,
    y + offset * 0.88,
    z + offset,
    size,
    size,
    1,
    color,
    -0.56,
    Math.PI / 4,
  ]);
}
