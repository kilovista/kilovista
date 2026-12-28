// SPDX-FileCopyrightText: 2026 Kilovista contributors
// SPDX-License-Identifier: Apache-2.0

import { useDisplay } from './display-clock';
import { useFrame, useThree } from '@react-three/fiber';
import { useEffect, useLayoutEffect, useMemo } from 'react';
import { BufferGeometry, Float32BufferAttribute, Vector2 } from 'three';
import type { WorldSceneProps } from './WorldMap';
import { angle, routes } from './game/district-layout';
import { feederPaths, plotScale } from './world-layout';
import { arrowDirection, campaignCables } from './world-mood';
import type { ScenePalette } from './world-light';
import { loadingTone, type District } from './world-preview';

const vertexShader = `
  attribute vec2 ribbon;
  attribute float feeder;
  uniform vec3 tones[4];
  uniform float direction[4];
  uniform float offset[4];
  uniform float gain[4];
  varying vec2 vRibbon;
  varying vec3 vTone;
  varying float vGain;
  varying float vMoving;
  void main() {
    int index = int(feeder);
    vRibbon = vec2(ribbon.x * direction[index] - offset[index], ribbon.y);
    vTone = tones[index];
    vGain = gain[index];
    vMoving = abs(direction[index]);
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

const fragmentShader = `
  uniform float showArrows;
  varying vec2 vRibbon;
  varying vec3 vTone;
  varying float vGain;
  varying float vMoving;
  void main() {
    float edge = abs(vRibbon.y);
    float phase = mod(vRibbon.x, 15.0);
    float core = 1.0 - smoothstep(.105,.26,edge);
    float glow = 0.86 * exp(-3.8 * edge);
    float tip=phase+edge*1.48;
    float pair=min(abs(tip-5.),abs(tip-6.));
    float shape=max(pair,edge*2.-.72);
    float arrow=(1.-smoothstep(.12,.25,shape))*vMoving*showArrows;
    float outline=(1.-smoothstep(.25,.48,shape))*vMoving*showArrows;
    vec3 cable=mix(vTone, vec3(1.), 1.-smoothstep(.005,.082,edge));
    vec3 ink=mix(cable, vTone*.08,outline);
    gl_FragColor=vec4(mix(ink,vec3(1.),arrow),max(outline,(core+glow)*vGain));
    #include <colorspace_fragment>
  }
`;

function ribbonGeometry(
  paths: readonly { points: readonly (readonly [number, number])[] }[],
  halfWidth: number,
  periodScale: number,
) {
  const positions: number[] = [];
  const ribbon: number[] = [];
  const feeders: number[] = [];
  const indices: number[] = [];
  for (const [feeder, { points }] of paths.entries()) {
    const start = feeders.length;
    // Work in the projection plane so bends keep a constant visible width.
    const path = points.map(
      ([x, z]) => new Vector2((x - z) * Math.SQRT1_2, (x + z) * Math.SQRT1_2 * Math.sin(angle)),
    );
    const normals = path.slice(1).map((point, index) => {
      const segment = point.clone().sub(path[index]!).normalize();
      return new Vector2(-segment.y, segment.x);
    });
    let distance = 0;
    for (const [index, point] of path.entries()) {
      if (index > 0) {
        distance += point.distanceTo(path[index - 1]!);
      }
      const before = normals[Math.max(0, index - 1)]!;
      const after = normals[Math.min(normals.length - 1, index)]!;
      const join = before.clone().add(after).normalize();
      const width = halfWidth / join.dot(before);
      for (const side of [-1, 1]) {
        const u = point.x + width * join.x * side;
        const v = point.y + width * join.y * side;
        const depth = v / Math.sin(angle);
        positions.push((u + depth) * Math.SQRT1_2, 4, (depth - u) * Math.SQRT1_2);
        ribbon.push(distance * periodScale, side);
        feeders.push(feeder);
      }
      if (index > 0) {
        const a = start + (index - 1) * 2;
        indices.push(a, a + 1, a + 2, a + 2, a + 1, a + 3);
      }
    }
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new Float32BufferAttribute(positions, 3));
  geometry.setAttribute('ribbon', new Float32BufferAttribute(ribbon, 2));
  geometry.setAttribute('feeder', new Float32BufferAttribute(feeders, 1));
  geometry.setIndex(indices);
  return geometry;
}

function feederUniforms(palette: ScenePalette) {
  return {
    tones: { value: feederPaths.map(() => palette.normal.clone()) },
    direction: { value: new Float32Array(feederPaths.length) },
    offset: { value: new Float32Array(feederPaths.length) },
    gain: { value: new Float32Array(feederPaths.length).fill(1) },
    showArrows: { value: 1 },
  };
}

type FeederUniforms = ReturnType<typeof feederUniforms>;
type FeederTone = ReturnType<typeof loadingTone>;

function configureArrows(
  uniforms: FeederUniforms,
  palette: ScenePalette,
  tones: readonly FeederTone[],
  power: Float32Array,
  energyFlow: boolean,
  motion: boolean,
  campaign: boolean,
) {
  for (const [index, tone] of tones.entries()) {
    uniforms.tones.value[index]!.copy(palette[tone]);
    uniforms.direction.value[index] = arrowDirection(power[index]!, campaign);
    if (!motion || tone !== 'overload') {
      uniforms.gain.value[index] = 1;
    }
  }
  uniforms.showArrows.value = Number(energyFlow);
}

function advanceArrows(
  uniforms: Pick<FeederUniforms, 'offset' | 'gain'>,
  tones: readonly FeederTone[],
  power: Float32Array,
  delta: number,
  elapsed: number,
) {
  for (const [index, tone] of tones.entries()) {
    const speed = Math.min(18, Math.abs(power[index]!) * 0.00024);
    const distance = uniforms.offset.value[index]! + speed * Math.min(delta, 0.1);
    uniforms.offset.value[index] = distance % 15;
    uniforms.gain.value[index] = tone === 'overload' ? 0.86 + 0.24 * Math.sin(elapsed * 2.4) : 1;
  }
}

function feederPower(district: District | undefined, run: WorldSceneProps['run'], step: number) {
  if (district) {
    return new Float32Array([
      district.A.transformerW[step]!,
      district.B.transformerW[step]!,
      district.block[step]!.connectionW,
    ]);
  }
  const totals = new Float32Array(feederPaths.length);
  for (const { id, feeder } of run.houses) {
    totals[feeder]! += run.houseNetW[id]![step]!;
  }
  return totals;
}

export function useFlowAnimation(
  animate: boolean,
  uniforms: Pick<FeederUniforms, 'offset' | 'gain'>,
  tones: FeederTone[],
  power: Float32Array,
) {
  const invalidate = useThree((state) => state.invalidate);
  useEffect(() => {
    if (animate) {
      const timer = window.setInterval(invalidate, 1000 / 30);
      return () => window.clearInterval(timer);
    }
  }, [animate, invalidate]);
  useFrame(({ clock }, delta) => {
    if (animate) {
      advanceArrows(uniforms, tones, power, delta, clock.elapsedTime);
    }
  });
}

const cableStyle = {
  district: { width: 21, period: 0.082 },
  estate: { width: 18, period: 0.105 },
  house: { width: 4, period: 0.35 },
};

export function WorldFeeders({
  palette,
  district,
  house,
  run,
  step,
  energyFlow,
  gridLimits,
  motion,
}: WorldSceneProps & { district?: District | undefined; palette: ScenePalette; motion: boolean }) {
  const overview = !!district;
  const count = run.feederRatios.length;
  const paths = useMemo(
    () =>
      overview
        ? routes
        : feederPaths.slice(0, count).map(({ points }) => ({
            points: points.map(([x, z]) => [x * plotScale, z * plotScale] as const),
          })),
    [overview, count],
  );
  const at = (step: number) => {
    if (district?.campaignFlow) {
      return campaignCables(district.campaignFlow, step, gridLimits, district.forecast);
    }
    const ratios = district
      ? [district.A.transformerRatio, district.B.transformerRatio, district.blockRatio]
      : run.feederRatios;
    return {
      power: feederPower(district, run, step),
      tones: ratios.map((series) => loadingTone(gridLimits ? series[step]! : 0)),
    };
  };
  const { power, tones } = at(step);
  const next = at(Math.min(95, step + 1)).tones;
  const animate = motion && (energyFlow || (!overview && tones.includes('overload')));
  return (
    <Cables
      transition={{ step, next }}
      campaign={!!district?.campaignFlow}
      {...{ paths, power, tones, energyFlow, animate, motion, palette }}
      {...cableStyle[overview ? 'district' : house ? 'house' : 'estate']}
    />
  );
}

export function Cables({
  transition,
  campaign = false,
  paths,
  power,
  tones,
  energyFlow,
  animate,
  motion,
  palette,
  width,
  period,
}: {
  transition?: { step: number; next: FeederTone[] };
  campaign?: boolean;
  paths: Parameters<typeof ribbonGeometry>[0];
  power: Float32Array;
  tones: FeederTone[];
  energyFlow: boolean;
  animate: boolean;
  motion: boolean;
  palette: ScenePalette;
  width: number;
  period: number;
}) {
  const invalidate = useThree((state) => state.invalidate);
  const geometry = useMemo(() => ribbonGeometry(paths, width, period), [paths, width, period]);
  const uniforms = useMemo(() => feederUniforms(palette), [palette]);
  useLayoutEffect(() => {
    configureArrows(uniforms, palette, tones, power, energyFlow, motion, campaign);
    invalidate();
  }, [campaign, energyFlow, invalidate, motion, palette, power, tones, uniforms]);
  useEffect(() => () => geometry.dispose(), [geometry]);
  useDisplay((position) => {
    if (!transition) {
      return;
    }
    const t = Math.min(1, Math.max(0, position - transition.step));
    tones.forEach((tone, i) =>
      uniforms.tones.value[i]!.lerpColors(palette[tone], palette[transition.next[i]!], t),
    );
  });
  useFlowAnimation(animate, uniforms, tones, power);
  return (
    <mesh geometry={geometry} renderOrder={1}>
      <shaderMaterial
        uniforms={uniforms}
        vertexShader={vertexShader}
        fragmentShader={fragmentShader}
        transparent
        depthWrite={false}
        toneMapped={false}
      />
    </mesh>
  );
}
