// SPDX-FileCopyrightText: 2026 Kilovista contributors
// SPDX-License-Identifier: Apache-2.0

import { ParkedCars } from './Hatchbacks';
import { useLayoutEffect, useMemo } from 'react';
import { SiteAlarm, equipmentParts, batteryDisplays, batteryLevel } from '../WorldEquipment';
import { WorldFeeders } from '../WorldFeeders';
import type { WorldSceneProps } from '../WorldMap';
import type { WorldMood } from '../world-mood';
import type { District } from '../world-preview';
import { useLightSamples } from '../world-light';
import { shop, lights } from './bakery-model';
import { Batches } from './Model';
import { buildings, reflections } from './buildings';
import { landscape } from './landscape';
import type { DistrictProps } from '../WorldDistrict';
import { ground, blocks, pitch, sites, square, modelScale } from './district-layout';

type Navigation = Pick<DistrictProps, 'onEstate' | 'onBlock'>;

function Bakery() {
  const store = useMemo(() => shop(), []);
  const windows = useMemo(() => lights().lamps, []);
  const [x, z] = ground(137, 552);
  return (
    <group position={[x, 0, z]} rotation-y={0.52} scale={0.8}>
      <group position-z={25}>
        <Batches parts={store} />
        <Batches parts={windows} />
      </group>
    </group>
  );
}

function DistrictTargets({ onEstate, onBlock }: Navigation) {
  const [x, z] = sites.BLOCK;
  return (
    <>
      <mesh visible={false} position={[x, 142, z]} onClick={onBlock}>
        <boxGeometry args={[141, 284, 131]} />
      </mesh>
      {(['A', 'B'] as const).map((id) => {
        const { origin, columns } = blocks[id];
        const cx = origin[0] + ((columns - 1) * pitch.x) / 2;
        const cz = origin[1] + 2.5 * pitch.z;
        return (
          <mesh key={id} visible={false} position={[cx, 20, cz]} onClick={() => onEstate(id)}>
            <boxGeometry args={[pitch.x * columns, 40, pitch.z * 6]} />
          </mesh>
        );
      })}
    </>
  );
}

type Props = WorldSceneProps &
  Navigation & {
    mood: WorldMood;
    district: District | undefined;
    motion: boolean;
    onReady: () => void;
  };

// Plan and finale frames can supply fresh arrays for the same purchases.
function useItems(items: WorldMood['equipment']) {
  const key = items.join(',');
  return useMemo(() => (key ? (key.split(',') as WorldMood['equipment']) : []), [key]);
}

export function useDistrictModels(mood: WorldMood, step: number, lightsOn: boolean) {
  const { season, panels, extraHomes, charge } = mood;
  const equipment = useItems(mood.equipment);
  const added = useItems(mood.added);
  const houses = useMemo(
    () => buildings({ season, equipment, added, panels, extraHomes }, lightsOn),
    [season, equipment, added, panels, lightsOn, extraHomes],
  );
  const gear = useMemo(
    () => equipmentParts({ season, equipment, added, panels }),
    [season, equipment, added, panels],
  );
  const a = batteryLevel(charge?.A?.[step]);
  const b = batteryLevel(charge?.B?.[step]);
  const station = batteryLevel(charge?.SUBSTATION?.[step]);
  const displays = useMemo(
    () => batteryDisplays(equipment, a, b, station),
    [equipment, a, b, station],
  );
  return { houses, gear, displays };
}

export function Riverside({ mood, onReady, ...props }: Props) {
  const { season, panels, alarm } = mood;
  const { light, next } = useLightSamples(props.step, season);
  const plaza = !!mood.extraHomes;
  const future = useMemo(() => landscape(next, plaza), [next, plaza]);
  const terrain = useMemo(() => landscape(light, plaza), [light, plaza]);
  const { lightsOn } = light;
  const flow = props.district?.campaignFlow;
  const glint = light.glint && props.energyFlow && !mood.summary;
  const exporting = (i: number) => glint && (flow?.[i]?.[props.step] ?? 0) < 0;
  const exportA = exporting(0);
  const exportB = exporting(1);
  const { extraHomes } = mood;
  const highlights = useMemo(
    () => reflections(panels, exportA, exportB, extraHomes),
    [panels, exportA, exportB, extraHomes],
  );

  const { houses, gear, displays } = useDistrictModels(mood, props.step, lightsOn);
  useLayoutEffect(onReady, [onReady]);
  return (
    <group scale={modelScale}>
      <Batches
        transition={{
          step: props.step,
          sunlight: next.terrainLight,
          next: future,
          pulse: mood.win && props.motion,
          lights: [light.lampStrength, next.lampStrength],
        }}
        parts={terrain}
        sunlight={light.terrainLight}
      />
      <Bakery />
      {!flow && <DistrictTargets {...props} />}
      <Batches
        transition={{
          step: props.step,
          sunlight: next.palette.sunlight,
          pulse: mood.win && props.motion,
          lights: [light.lampStrength, next.lampStrength],
        }}
        parts={houses}
        sunlight={light.palette.sunlight}
      />
      <Batches parts={highlights} />
      <Batches parts={gear} />
      <Batches parts={displays} />
      {!!extraHomes && (
        <ParkedCars
          scale={square.scale}
          places={square.bays.map((offset) => ({
            x: square.center[0] + offset - 4,
            z: square.center[1],
            charging: props.step >= 16 && props.step < 32,
          }))}
        />
      )}
      {!mood.summary && (props.gridLimits || props.energyFlow) && (
        <WorldFeeders {...props} palette={light.palette} />
      )}
      {mood.changed?.map((site, i) => (
        <SiteAlarm
          key={site}
          site={site}
          motion={props.motion}
          tint={i && mood.dominant ? 0x00d6ee : 0xffc447}
        />
      ))}
      {alarm && <SiteAlarm site={alarm} motion={props.motion} />}
    </group>
  );
}
