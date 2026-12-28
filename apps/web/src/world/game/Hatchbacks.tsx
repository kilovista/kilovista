// SPDX-FileCopyrightText: 2026 Kilovista contributors
// SPDX-License-Identifier: Apache-2.0

import { useLayoutEffect, useRef, useMemo, useEffect } from 'react';
import { Color, Object3D, type InstancedMesh, type ShaderMaterial } from 'three';
import { interpolate, useDisplay } from '../display-clock';
import { bayX, carZ, carScale } from './case-camera';
import { hatchback, finish, wallLead, farWallLead, distantCar } from './car';
import type { CarSession } from './case-cars';

const paint = [0xd5cfdf, 0x066ccb, 0x7886a3, 0x04cbbc, 0x166de0, 0xffbb15, 0xe3dae8, 0xf33036];
type Kind = keyof typeof hatchback;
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

function Fleet({ cars, kind, warm, wall, far, step, next }: Props & { kind: Kind }) {
  const parts = far ? distantCar : hatchback;
  const cable = far ? farWallLead : wallLead;
  const ref = useRef<InstancedMesh>(null);
  const material = useMemo(() => finish(kind, 0), [kind]);
  useDisplay((position) => {
    const shader = ref.current?.material as ShaderMaterial | undefined;
    if (shader && step !== undefined && next !== undefined) {
      shader.uniforms.warm!.value = interpolate(warm, next, position - step);
    }
  });
  useEffect(() => () => material.dispose(), [material]);
  useLayoutEffect(() => {
    const mesh = ref.current!;
    (mesh.material as ShaderMaterial).uniforms.warm!.value = warm;
    let count = 0;
    mesh.setColorAt(0, new Color());
    const pose = new Object3D();
    cars.forEach(({ charging, x, y, z, yaw, scale, paint }) => {
      pose.position.set(x, y, z);
      pose.rotation.y = yaw;
      pose.scale.setScalar(scale);
      pose.updateMatrix();
      mesh.setMatrixAt(count, pose.matrix);
      mesh.setColorAt(count++, new Color(kind === 'lamps' && !charging ? 0 : paint));
    });
    mesh.count = count;
    mesh.instanceMatrix.needsUpdate = true;
    mesh.instanceColor!.needsUpdate = true;
  }, [cars, kind, material, warm]);
  return (
    <instancedMesh
      ref={ref}
      args={[wall && kind === 'lead' ? cable : parts[kind], material, cars.length]}
      frustumCulled={false}
    />
  );
}
export function FleetParts(props: Props) {
  return (Object.keys(hatchback) as Kind[])
    .filter((kind) => !props.customLead || kind !== 'lead')
    .filter((kind) => !props.wall || !['post', 'screen', 'glow'].includes(kind))
    .map((kind) => {
      const cars = props.cars.filter(
        (car) =>
          kind === 'post' ||
          kind === 'screen' ||
          (car.present && (!(kind === 'lead' || kind === 'glow') || car.charging)),
      );
      return cars.length > 0 && <Fleet {...props} cars={cars} key={kind} kind={kind} />;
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
  if (!places.length) {
    return null;
  }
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
