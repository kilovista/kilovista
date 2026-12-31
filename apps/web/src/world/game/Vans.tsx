// SPDX-FileCopyrightText: 2026 Kilovista contributors
// SPDX-License-Identifier: Apache-2.0

import { useLayoutEffect, useMemo, useRef } from 'react';
import {
  Color,
  CylinderGeometry,
  type Group,
  Matrix4,
  PlaneGeometry,
  type InstancedMesh,
  type BufferGeometry,
} from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { mergeAndDispose, useGeometry } from '../scene-geometry';
import { useThree } from '@react-three/fiber';
import { finish, carTires, charger, patch } from './car';
import { useDisplay } from '../display-clock';
import { bays } from './bakery-model';

function box(x: number, y: number, z: number, w: number, h: number, d: number, r = 0.3) {
  return new RoundedBoxGeometry(w, h, d, 2, r).translate(x, y, z);
}

const sides = [-1, 1];
function paired(make: (s: number) => BufferGeometry) {
  return mergeAndDispose(sides.map(make));
}

function van() {
  // Move the rear axle back under the cargo floor, retaining the hatchback tyres.
  const tires = carTires();
  const points = tires.getAttribute('position');
  for (let i = 0; i < points.count; i++) {
    const z = points.getZ(i);
    points.setX(i, points.getX(i) * 1.09);
    points.setY(i, points.getY(i) * 1.19);
    if (z < 0) {
      points.setZ(i, z - 6);
    }
  }
  const body = mergeAndDispose([
    box(0, 12, -8, 18.6, 20.5, 26, 1.1),
    box(0, 6, 11, 18, 8.6, 16, 1.5),
    box(0, 13, 7.3, 17.6, 10.5, 7.6, 1.1),
    new RoundedBoxGeometry(17.5, 9, 2, 2, 0.5).rotateX(-0.6).translate(0, 13.2, 13.1),
    box(0, 17.7, 8, 17.9, 1.6, 7.9, 0.72),
  ]);
  const glass = patch(18, 8, (u, v) => {
    const t = 2 * u - 1;
    const h = v + 0.048 * (1 - 2 * v) * t ** 12;
    return [t * (7.98 - 0.18 * h), 10.18 + 6.85 * h, 17.16 - 4.87 * h - 0.12 * t * t];
  });
  const windows = paired((s) =>
    patch(6, 4, (u, v) => [8.86 * s, 10.25 + 6.67 * v, 5.55 + u * (10.3 - 4.85 * v)]),
  );
  const pillars = paired((s) =>
    patch(4, 4, (u, v) => [s * (8.76 - u * 1.12), 10 + v * 7.6, 16.42 - 5.17 * v + u * 0.42]),
  );
  const mirrors = paired((s) => box(9.7 * s, 11.1, 14, 2.4, 2.25, 1.75, 0.46));
  const grille = mergeAndDispose([
    box(0, 3.55, 18.83, 17.7, 2.65, 1.33, 0.58),
    box(0, 7.5, 18.98, 9.3, 2.5, 0.51),
    box(0, 10.28, 17.15, 15.8, 0.51, 0.51),
    ...sides.flatMap((s) => [
      box(s * 8.98, 9.5, 9, 0.35, 0.5, 1.6),
      box(s * 9.18, 5, -7, 0.6, 1.1, 26),
      box(s * 9.1, 14.4, 5, 0.42, 7, 0.8),
    ]),
  ]);
  const lights = paired((s) => box(6.5 * s, 7.62, 18.92, 3.72, 2, 0.64, 0.42));
  const trim = mergeAndDispose([
    ...sides.flatMap((s) =>
      [12.4, -14].map((z) =>
        new CylinderGeometry(1.43, 1.43, 0.2, 12)
          .rotateZ(Math.PI / 2)
          .translate(9.98 * s, 3.8, z)
          .toNonIndexed(),
      ),
    ),
    box(0, 3.85, 19.56, 5.7, 1.4, 0.15, 0.06),
    box(0, 7.5, 19.24, 1.55, 1, 0.15),
    ...[6.88, 8.12].map((y) => box(0, y, 19.25, 8, 0.14, 0.12)),
  ]);
  const stripe = paired((s) => box(9.32 * s, 10.6, -8, 0.14, 1.5, 24, 0.06));
  const glow = mergeAndDispose([
    new PlaneGeometry(10, 10).translate(16.9, 11.5, 2.6),
    ...sides.map((s) => new PlaneGeometry(8, 7).translate(6.4 * s, 8, 20)),
  ]);
  return {
    ...charger(),
    body,
    glass,
    windows,
    tires,
    grille,
    mirrors,
    lamps: lights,
    trim,
    stripe,
    glow,
    pillars,
  };
}

type Part = keyof ReturnType<typeof van>;
function Row({
  kind,
  geometry,
  charging,
}: {
  kind: Part;
  geometry: BufferGeometry;
  charging: boolean;
}) {
  const ref = useRef<InstancedMesh>(null);
  const material = useMemo(() => {
    return finish(kind === 'trim' || kind === 'stripe' || kind === 'pillars' ? 'body' : kind, 0.72);
  }, [kind]);
  useGeometry(geometry);
  useLayoutEffect(() => {
    const mesh = ref.current;
    if (!mesh) {
      return;
    }
    const tint = new Color(
      kind === 'stripe' ? 0xff7700 : kind === 'lamps' && !charging ? 0 : 0xffffff,
    );
    bays.forEach((x, i) => {
      mesh.setMatrixAt(i, new Matrix4().makeScale(1, 0.92, 0.92).setPosition(x, 1.5, 62));
      mesh.setColorAt(i, tint);
    });
    mesh.instanceMatrix.needsUpdate = true;
    mesh.instanceColor!.needsUpdate = true;
  }, [charging, kind]);
  return (
    <instancedMesh
      ref={ref}
      args={[geometry, undefined, bays.length]}
      visible={charging || (kind !== 'glow' && kind !== 'lead')}
    >
      <shaderMaterial {...material} />
    </instancedMesh>
  );
}

export function Vans({
  distance,
  charging,
  departing,
  gone,
}: {
  charging: boolean;
  distance: number;
  departing: number | undefined;
  gone: boolean;
}) {
  const fleet = useRef<Group>(null);
  const invalidate = useThree((state) => state.invalidate);
  useDisplay((position) => {
    if (fleet.current && departing !== undefined) {
      fleet.current.position.z =
        distance * Math.min(1, Math.max(0, (position - departing) / 4)) ** 2;
      invalidate();
    }
  });
  useLayoutEffect(() => {
    if (fleet.current && departing === undefined) {
      fleet.current.position.z = 0;
      invalidate();
    }
  }, [departing, invalidate]);
  const { post, screen, ...parts } = useMemo(() => van(), []);
  return (
    <>
      <Row kind="post" geometry={post} charging={charging} />
      <Row kind="screen" geometry={screen} charging={charging} />
      <group ref={fleet} visible={!gone} position-z={0}>
        {(Object.keys(parts) as (keyof typeof parts)[]).map((kind) => (
          <Row key={kind} kind={kind} geometry={parts[kind]} charging={charging} />
        ))}
      </group>
    </>
  );
}
