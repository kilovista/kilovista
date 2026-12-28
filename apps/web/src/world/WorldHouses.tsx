// SPDX-FileCopyrightText: 2026 Kilovista contributors
// SPDX-License-Identifier: Apache-2.0

import { useLayoutEffect, useMemo } from 'react';
import { ParkedCars } from './game/Hatchbacks';
import { Batches } from './game/Model';
import { modelScale } from './game/district-layout';
import { parkingPlaces, estateGround, homes, plot, signals } from './estate-model';
import { WorldFeeders } from './WorldFeeders';
import type { WorldSceneProps } from './WorldMap';
import { useLightSamples } from './world-light';

export function WorldHouses(props: WorldSceneProps & { motion: boolean; onReady: () => void }) {
  const { run, step, energyFlow, gridLimits, onSelectHouse, house, onReady, tutorial } = props;
  const tutorialCharging =
    tutorial &&
    tutorial.phase === 'play' &&
    tutorial.data.choices[tutorial.index]!.carW[tutorial.step]! > 0;
  const { light, next } = useLightSamples(step);
  const count = run.feederRatios.length;
  const future = useMemo(() => estateGround(count, next), [count, next]);
  const land = useMemo(() => estateGround(count, light), [count, light]);
  const houses = useMemo(
    () => homes(run, house?.id, light.moonlight),
    [run, house, light.moonlight],
  );
  const state = useMemo(
    () => signals(run, step, energyFlow, house?.id, tutorialCharging),
    [run, step, energyFlow, house, tutorialCharging],
  );
  useLayoutEffect(onReady, [onReady]);
  return (
    <group scale={modelScale}>
      <Batches transition={{ step, sunlight: 1, next: future }} parts={land} />
      <Batches
        transition={{ step, sunlight: next.palette.sunlight }}
        parts={houses}
        sunlight={light.palette.sunlight}
      />
      <ParkedCars
        far={!house && !tutorial}
        wall
        places={parkingPlaces(run, step, house?.id, tutorialCharging)}
      />
      <Batches parts={state} sunlight={light.palette.sunlight} />
      {(energyFlow || gridLimits) && <WorldFeeders {...props} palette={light.palette} />}
      {run.houses.map(({ id }) => {
        const { x, z } = plot(id);
        return (
          <mesh
            key={id}
            visible={false}
            position={[x, 24, z]}
            onClick={(event) => {
              event.stopPropagation();
              onSelectHouse(id);
            }}
          >
            <boxGeometry args={[50, 48, 45]} />
          </mesh>
        );
      })}
    </group>
  );
}
