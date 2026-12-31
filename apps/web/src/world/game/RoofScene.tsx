// SPDX-FileCopyrightText: 2026 Kilovista contributors
// SPDX-License-Identifier: Apache-2.0

import { useFrame, useThree } from '@react-three/fiber';
import { useLayoutEffect, useMemo, useRef, type ReactNode } from 'react';
import {
  AdditiveBlending,
  Color,
  Matrix4,
  Vector3,
  PCFShadowMap,
  MathUtils,
  type DirectionalLight,
  type HemisphereLight,
  type InstancedMesh,
  type MeshBasicMaterial,
  type OrthographicCamera,
  type WebGLRenderer,
  type ShaderMaterial,
} from 'three';
import { UiIcon } from '../../ui/UiIcon';
import { interpolate, useDisplay } from '../display-clock';
import { CaseCanvas } from './CaseCanvas';
import { CaseTime, Trouble } from './CaseParts';
import { cableFlow, houseTurn, roofPlan, reading, sample } from './case-roof';
import { Batches, fillInstances, model, type Model } from './Model';
import { cableFragment, cableVertex } from './roof-cable';
import { home, lots, street } from './roof-model';
import type { Session } from './use-case';
import './RoofScene.css';

type Props = { game: Session };
type Parts = Model['solid'];

function Instances({
  parts,
  trees = false,
  turn,
  children,
  flat = false,
}: {
  parts: Parts;
  trees?: boolean;
  turn?: ReturnType<typeof useTurn>;
  children?: ReactNode;
  flat?: boolean;
}) {
  const ref = useRef<InstancedMesh>(null);
  const local = useRef<Matrix4[]>([]);
  const transform = useMemo(() => new Matrix4(), []);
  const target = useMemo(() => new Matrix4(), []);
  const last = useRef<number | undefined>(undefined);
  useLayoutEffect(() => {
    const mesh = ref.current!;
    fillInstances(mesh, turn ? lots.flatMap(() => parts) : parts);
    if (turn) {
      local.current = parts.map((_, i) => {
        const m = new Matrix4();
        mesh.getMatrixAt(i, m);
        return m;
      });
      last.current = undefined;
    }
  }, [parts, turn]);
  useFrame(() => {
    if (!turn || turn.current.yaw === last.current) {
      return;
    }
    const mesh = ref.current;
    if (!mesh) {
      return;
    }
    transform.makeRotationY(turn.current.yaw);
    lots.forEach(({ x, z }, i) => {
      transform.setPosition(x, 0, z);
      local.current.forEach((part, j) =>
        mesh.setMatrixAt(i * parts.length + j, target.multiplyMatrices(transform, part)),
      );
    });
    mesh.instanceMatrix.needsUpdate = true;
    last.current = turn.current.yaw;
  });
  return (
    <instancedMesh
      ref={ref}
      args={[undefined, undefined, parts.length * (turn ? lots.length : 1)]}
      castShadow={!children}
      receiveShadow={!children}
      frustumCulled={false}
    >
      {trees ? <icosahedronGeometry args={[1, 1]} /> : flat ? <planeGeometry /> : <boxGeometry />}
      {children ?? <meshLambertMaterial flatShading={trees} />}
    </instancedMesh>
  );
}

// Rotate the whole lot around its own centre without rebuilding the batches.
function useTurn(angle: number) {
  const invalidate = useThree((s) => s.invalidate);
  const turn = useRef({ from: angle, yaw: angle, start: 0 });
  useLayoutEffect(() => {
    const state = turn.current;
    state.start = performance.now();
    state.from = window.matchMedia('(prefers-reduced-motion: reduce)').matches ? angle : state.yaw;
    invalidate();
  }, [angle, invalidate]);
  useFrame(() => {
    const state = turn.current;
    if (state.yaw === angle) {
      return;
    }
    const t = MathUtils.smoothstep(performance.now() - state.start, 0, 500);
    state.yaw = interpolate(state.from, angle, t);
    if (state.yaw !== angle) {
      invalidate();
    }
  }, -1);
  return turn;
}

const panelVertex = `
  varying vec3 normalWorld;
  void main(){
    normalWorld=normalize(mat3(instanceMatrix)*normal);
    gl_Position=projectionMatrix*modelViewMatrix*instanceMatrix*vec4(position,1.);
  }`;
const panelFragment = `
  varying vec3 normalWorld;
  uniform vec3 sun;
  uniform float power;
  uniform float day;
  void main(){
    float key=max(0.,dot(normalWorld,sun));
    vec3 blue=vec3(.002,.021,.108)*(.21+.79*day);
    gl_FragColor=vec4(blue+vec3(.004,.032,.11)*key*power,1.);
    #include <colorspace_fragment>
  }`;

const glowVertex = `
  varying vec2 p;
  void main(){
    p=uv*2.-1.;
    vec4 center=modelViewMatrix*instanceMatrix[3];
    center.xy+=position.xy*length(instanceMatrix[0].xyz);
    center.z+=7.;
    gl_Position=projectionMatrix*center;
  }`;
const glowFragment = `
  varying vec2 p;
  uniform float strength;
  void main(){
    gl_FragColor=vec4(1.,.51,.1,strength*pow(max(0.,1.-length(p)),2.));
  }`;

function frameStreet(
  view: OrthographicCamera,
  gl: WebGLRenderer,
  size: { width: number; height: number },
) {
  view.position.set(82, 549, 350);
  view.lookAt(0, 9, 0);
  view.zoom = Math.min(size.width / 366, size.height / 285);
  view.updateProjectionMatrix();
  gl.shadowMap.enabled = true;
  gl.shadowMap.type = PCFShadowMap;
}

const dusk = new Color(0xff903a);
const ground = new Color(0xa6a0ad);
const blueSky = new Color(0xdce9ff);
const sunset = new Color(0xffcd86);
const windowLight = new Color(0xffce58);

function useStreetLight(game: Session) {
  const invalidate = useThree((s) => s.invalidate);
  const capacity = useMemo(
    () => Math.max(1, ...game.data.choices.flatMap((c) => c.series.madeW!)),
    [game.data],
  );
  const sun = useRef<DirectionalLight>(null);
  const sky = useRef<HemisphereLight>(null);
  const glass = useRef<MeshBasicMaterial>(null);
  const face = useRef<ShaderMaterial>(null);
  const shine = useMemo(
    () => ({ sun: { value: new Vector3() }, power: { value: 0 }, day: { value: 0 } }),
    [],
  );
  const glow = useRef<ShaderMaterial>(null);
  const wire = useRef<ShaderMaterial>(null);
  const bulbs = useRef<MeshBasicMaterial>(null);
  const uniforms = useMemo(
    () => ({ flow: { value: 0 }, arrow: { value: 0 }, offset: { value: 0 } }),
    [],
  );
  const warmth = useMemo(() => ({ strength: { value: 0 } }), []);
  function light(position: number) {
    const { day: daylight, sun: bearing, grid, made } = sample(game, position);
    // Keep skylight into twilight while the sun drops towards the horizon.
    const day = 1 - (1 - daylight) ** 3;
    const warm = 1 - MathUtils.smoothstep(daylight, 0.52, 1);
    const lamps = 1 - MathUtils.smoothstep(daylight, 0.08, 0.49);
    const key = sun.current;
    const hemisphere = sky.current;
    if (
      !key ||
      !hemisphere ||
      !glass.current ||
      !bulbs.current ||
      !glow.current ||
      !face.current ||
      !wire.current
    ) {
      return;
    }
    key.position.set(bearing.x * 300, 58 + daylight ** 3 * 350, bearing.z * 300);
    key.color.set(0xfff5df).lerp(dusk, warm);
    key.intensity = day * 2.35;
    hemisphere.groundColor.set(0x776a94).lerp(ground, day);
    hemisphere.intensity = 0.86 + day * 1.34 + warm * day * 0.54;
    hemisphere.color
      .set(0x8db5ff)
      .lerp(blueSky, day)
      .lerp(sunset, warm * day);
    glass.current.color.set(0x536e91).lerp(windowLight, lamps);
    bulbs.current.color.setScalar(0.32 + lamps);
    glow.current.uniforms.strength!.value = lamps;
    const panel = face.current.uniforms;
    panel.sun!.value.copy(key.position).normalize();
    panel.power!.value = made / capacity;
    panel.day!.value = day;
    const { flow, arrow } = cableFlow(grid, game.data.goals[0]!.limit);
    wire.current.uniforms.arrow!.value = arrow;
    wire.current.uniforms.flow!.value = flow;
    wire.current.uniforms.offset!.value = game.phase === 'play' ? position * 1.8 : 0;
    invalidate();
  }
  useLayoutEffect(() => {
    light(game.step);
  });
  useDisplay((position) => {
    if (game.phase === 'play') {
      light(position);
    }
  });

  return { sun, sky, glass, face, shine, glow, wire, bulbs, uniforms, warmth };
}

function Street({ game, ready }: Props & { ready: () => void }) {
  const { direction, n } = roofPlan(game);
  const { size, camera, invalidate, gl } = useThree();
  const scene = useMemo(() => street(), []);
  const shadows = useMemo(() => ({ ...model(), shade: scene.shade, glow: scene.glow }), [scene]);
  const plan = useMemo(() => home(direction, n), [direction, n]);
  const turn = useTurn(houseTurn(direction));
  const { sun, sky, glass, face, shine, glow, wire, bulbs, uniforms, warmth } =
    useStreetLight(game);
  useLayoutEffect(() => {
    frameStreet(camera as OrthographicCamera, gl, size);
    invalidate();
    ready();
  }, [camera, size, gl, invalidate, ready]);
  return (
    <>
      <hemisphereLight ref={sky} groundColor={0xaaa1bd} />
      <directionalLight
        ref={sun}
        castShadow
        shadow-mapSize={[1536, 1536]}
        shadow-camera-left={-290}
        shadow-camera-right={290}
        shadow-camera-top={290}
        shadow-camera-bottom={-290}
        shadow-camera-far={1050}
        shadow-normalBias={0.45}
        shadow-bias={-0.0003}
      />
      <Instances parts={scene.solid} />
      <Instances parts={scene.trees} trees />
      <Instances parts={scene.lit}>
        <meshBasicMaterial ref={bulbs} />
      </Instances>
      <Batches parts={shadows} />

      <Instances turn={turn} parts={plan.m.solid} />
      <Instances turn={turn} parts={plan.m.trees} trees />
      <Instances turn={turn} parts={plan.m.lit}>
        <meshBasicMaterial ref={glass} />
      </Instances>
      <Instances turn={turn} parts={plan.faces}>
        <shaderMaterial
          ref={face}
          uniforms={shine}
          vertexShader={panelVertex}
          fragmentShader={panelFragment}
        />
      </Instances>
      <Instances turn={turn} parts={plan.m.glow} flat>
        <shaderMaterial
          ref={glow}
          transparent
          depthWrite={false}
          blending={AdditiveBlending}
          uniforms={warmth}
          vertexShader={glowVertex}
          fragmentShader={glowFragment}
        />
      </Instances>

      <mesh rotation-x={-Math.PI / 2} position-y={3} renderOrder={2}>
        <planeGeometry args={[340, 100]} />
        <shaderMaterial
          ref={wire}
          transparent
          depthWrite={false}
          uniforms={uniforms}
          vertexShader={cableVertex}
          fragmentShader={cableFragment}
        />
      </mesh>
    </>
  );
}

function Flow({ game }: Props) {
  const ref = useRef<HTMLSpanElement>(null);
  const { t, fixed, data, choice, frame, length } = game;
  const limit = data.goals[0]!.limit;
  function text(grid: number) {
    const p = fixed(Math.abs(grid) / 1000, 1);
    return -grid > limit
      ? p + ' / ' + limit / 1000 + ' kW'
      : p + ' kW ' + t(grid < 0 ? 'cases.roof.out' : 'cases.roof.incoming');
  }
  const grid = choice.series.gridW![frame % length]!;
  useDisplay((position) => {
    if (game.phase === 'play' && ref.current) {
      const watts = reading(choice.series.gridW!, position);
      const label = text(watts);
      if (ref.current.textContent !== label) {
        ref.current.textContent = label;
      }
      const tag = ref.current.parentElement!;
      tag.dataset.over = String(-watts > limit);
      tag.dataset.incoming = String(watts >= 0);
    }
  });
  return (
    <div className="case-tag roof-flow" data-over={-grid > limit} data-incoming={grid >= 0}>
      <UiIcon name="bolt" />
      <span ref={ref}>{text(grid)}</span>
    </div>
  );
}

export default function RoofScene({ game }: Props) {
  const { phase, t } = game;
  const { options } = roofPlan(game);
  return (
    <section
      className="case-view case-full roof-view"
      aria-label={t('cases.roof.place')}
      data-mode={phase}
    >
      <div className="case-window">
        <CaseCanvas icon="solar">{(ready) => <Street game={game} ready={ready} />}</CaseCanvas>
        <div className="case-frame">
          <Flow game={game} key={phase} />
          {phase === 'plan' && (
            <div className="case-tag roof-plan">
              <UiIcon name="solar" />
              {t('cases.roof.plan', options)}
            </div>
          )}
        </div>
        {phase === 'plan' && <Trouble>{t('cases.roof.trouble')}</Trouble>}
        {(phase === 'plan' || (phase === 'result' && game.cause?.key !== 'generation')) && (
          <CaseTime step={game.step} sky={game.sky} />
        )}
      </div>
    </section>
  );
}
