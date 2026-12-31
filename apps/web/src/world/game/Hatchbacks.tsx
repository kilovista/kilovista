// SPDX-FileCopyrightText: 2026 Kilovista contributors
// SPDX-License-Identifier: Apache-2.0

import { useLayoutEffect, useRef, useMemo } from 'react';
import { useThree } from '@react-three/fiber';
import { useGeometry, useInstanceCapacity } from '../scene-geometry';
import { Color, Object3D, type InstancedMesh, type ShaderMaterial } from 'three';
import { interpolate, useDisplay } from '../display-clock';
import { bayX, carZ, carScale } from './case-camera';
import { hatchback, finish } from './car';
import type { CarSession } from './case-cars';

const paint = [0xd5cfdf, 0x066ccb, 0x7886a3, 0x04cbbc, 0x166de0, 0xffbb15, 0xe3dae8, 0xf33036];
type Parts = ReturnType<typeof hatchback>;
type Kind = keyof Parts;
type Car = {
  x: number;
  z: number;
  y: number;
  scale: number;
  yaw: number;
  paint: number;
  charging: boolean;
  present: boolean;
};
type Lighting = { warm: number; step?: number; next?: number };
type Props = Lighting & { cars: Car[]; far?: boolean; wall?: boolean; customLead?: boolean };

function Fleet({
  cars,
  kind,
  warm,
  geometry,
  capacity,
  step,
  next,
}: Props & { kind: Kind; geometry: Parts[Kind]; capacity: number }) {
  const invalidate = useThree((state) => state.invalidate);
  useGeometry(geometry);
  const ref = useRef<InstancedMesh>(null);
  const material = useMemo(() => finish(kind, 0), [kind]);
  useDisplay((position) => {
    const shader = ref.current?.material as ShaderMaterial | undefined;
    if (shader && step !== undefined && next !== undefined) {
      shader.uniforms.warm!.value = interpolate(warm, next, position - step);
      invalidate();
    }
  });
  useLayoutEffect(() => {
    const mesh = ref.current;
    if (!mesh) {
      return;
    }
    (mesh.material as ShaderMaterial).uniforms.warm!.value = warm;
    let count = 0;
    const tint = new Color();
    if (!mesh.instanceColor) {
      mesh.setColorAt(0, tint);
    }
    const pose = new Object3D();
    cars.forEach(({ charging, x, y, z, yaw, scale, paint }) => {
      pose.position.set(x, y, z);
      pose.rotation.y = yaw;
      pose.scale.setScalar(scale);
      pose.updateMatrix();
      mesh.setMatrixAt(count, pose.matrix);
      mesh.setColorAt(count++, tint.setHex(kind === 'lamps' && !charging ? 0 : paint));
    });
    mesh.count = count;
    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) {
      mesh.instanceColor.needsUpdate = true;
    }
    invalidate();
  }, [cars, kind, capacity, geometry, warm, invalidate]);
  return (
    <instancedMesh
      ref={ref}
      args={[geometry, undefined, capacity]}
      frustumCulled={false}
      visible={cars.length > 0}
    >
      <shaderMaterial {...material} />
    </instancedMesh>
  );
}
export function FleetParts(props: Props) {
  const { far, wall } = props;
  const capacity = useInstanceCapacity(props.cars.length);
  const parts = useMemo(() => hatchback(far, wall), [far, wall]);
  return (Object.keys(parts) as Kind[])
    .filter((kind) => !props.customLead || kind !== 'lead')
    .filter((kind) => !props.wall || !['post', 'screen', 'glow'].includes(kind))
    .map((kind) => {
      const cars = props.cars.filter(
        (car) =>
          kind === 'post' ||
          kind === 'screen' ||
          (car.present && (!(kind === 'lead' || kind === 'glow') || car.charging)),
      );
      return (
        capacity > 0 && (
          <Fleet
            {...props}
            cars={cars}
            key={kind}
            kind={kind}
            capacity={capacity}
            geometry={parts[kind]}
          />
        )
      );
    });
}
export function Hatchbacks({ cars, ...light }: Lighting & { cars: CarSession['cars'] }) {
  return (
    <FleetParts
      {...light}
      cars={cars.map(({ present, charging }, i) => ({
        present,
        charging,
        x: bayX(i) / carScale,
        y: 0,
        z: carZ(i) / carScale,
        scale: 1,
        yaw: 0,
        paint: paint[i]!,
      }))}
    />
  );
}
export function ParkedCars({
  places,
  scale,
  wall = false,
  far = false,
}: {
  places: { x: number; z: number; charging: boolean }[];
  scale?: number;
  far?: boolean;
  wall?: boolean;
}) {
  return (
    <FleetParts
      wall={wall}
      far={far}
      warm={1}
      cars={places.map((place, i) => ({
        ...place,
        y: wall ? 1.95 : 3.4,
        scale: scale ?? (wall ? 0.74 : 0.82),
        yaw: 0,
        present: true,
        paint: paint[i % paint.length]!,
      }))}
    />
  );
}
