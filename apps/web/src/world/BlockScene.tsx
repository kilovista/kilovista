// SPDX-FileCopyrightText: 2026 Kilovista contributors
// SPDX-License-Identifier: Apache-2.0

import type { Camera } from '@react-three/fiber';
import { Canvas, useThree } from '@react-three/fiber';
import { useLayoutEffect, useMemo, useState } from 'react';
import { SceneErrorBoundary } from './SceneErrorBoundary';
import { WebGlContextStatus, useSceneStatus, webGlAvailable } from './webgl-context';
import { UiIcon } from '../ui/UiIcon';
import { useBlockLabels, type BlockProps } from './WorldBlock';
import { useSceneMotion } from './WorldScene';
import { useLightSamples } from './world-light';
import { Batches } from './game/Model';
import { angle, modelScale } from './game/district-layout';
import { Cables } from './WorldFeeders';
import { loadingTone } from './world-preview';
import { ParkedCars } from './game/Hatchbacks';
import { bays, blockModel, connection } from './block-model';

type BuildingProps = Pick<BlockProps, 'reading'> & {
  running: boolean;
  step: number;
  energyFlow: boolean;
  gridLimits: boolean;
};

function frameTower(camera: Camera, width: number, height: number) {
  camera.zoom = Math.min(width / 550, height / 500) / modelScale;
  camera.lookAt(0, 125 * modelScale, 0);
  camera.updateProjectionMatrix();
}

function Tower({
  ready,
  running,
  reading,
  step,
  energyFlow,
  gridLimits,
}: BuildingProps & { ready: () => void }) {
  const { light, next } = useLightSamples(step);
  const motion = useSceneMotion() && running;
  const charging = reading.systems[2].watts > 0;
  const future = useMemo(() => blockModel(next), [next]);
  const parts = useMemo(() => blockModel(light), [light]);
  const { camera, size, invalidate } = useThree();
  useLayoutEffect(() => {
    frameTower(camera, size.width, size.height);
    invalidate();
  }, [camera, size, invalidate]);
  useLayoutEffect(ready, [ready]);
  return (
    <group scale={modelScale}>
      <ParkedCars far places={bays.map((x) => ({ x, z: 110, charging }))} />
      <Batches
        transition={{ step, sunlight: next.palette.sunlight, next: future }}
        parts={parts}
        sunlight={light.palette.sunlight}
      />
      {(energyFlow || gridLimits) && (
        <Cables
          transition={{ step, next: [loadingTone(gridLimits ? reading.nextRatio : 0)] }}
          paths={connection}
          width={12}
          period={0.19}
          palette={light.palette}
          energyFlow={energyFlow}
          motion={motion}
          animate={motion && energyFlow}
          tones={[loadingTone(gridLimits ? reading.ratio : 0)]}
          power={new Float32Array([reading.connectionW])}
        />
      )}
    </group>
  );
}

function TowerMap() {
  return (
    <svg className="block-overlay" viewBox="0 0 110 100" aria-hidden="true">
      <path d="M40 91V10H70V91Z" fill="var(--kv-raised)" stroke="var(--kv-line)" />
      <path d="M44 10L47 5H66L63 10Z" fill="var(--kv-accent)" />
      {Array.from({ length: 12 }, (_, i) => (
        <path
          key={i}
          d={`M43 ${15 + i * 5.5}h24`}
          stroke="var(--kv-focus)"
          strokeWidth="2"
          strokeDasharray="3 2"
        />
      ))}
      <path d="M44 91V83H66V91" fill="var(--kv-panel)" />
    </svg>
  );
}

function Building(props: BuildingProps) {
  const [available] = useState(webGlAvailable);
  const status = useSceneStatus();
  if (!available || status.failed) {
    return <TowerMap />;
  }
  const covered = !status.ready || status.contextLost;
  return (
    <SceneErrorBoundary fallback={<TowerMap />} onError={status.onFailure}>
      <div
        className="world-canvas"
        data-context-lost={status.contextLost}
        data-covered={covered}
        aria-hidden="true"
      >
        <Canvas
          orthographic
          camera={{ position: [300, 125 * modelScale + Math.SQRT2 * 300 * Math.tan(angle), 300] }}
          frameloop="demand"
          gl={{ alpha: true, antialias: true }}
          dpr={1.25}
        >
          <WebGlContextStatus onLostChange={status.setContextLost} />

          <Tower ready={status.onReady} {...props} />
        </Canvas>
      </div>
      {status.contextLost && <TowerMap />}
    </SceneErrorBoundary>
  );
}

// Coordinates in the fixed orthographic frame, from roof to garage.
const routes = [
  { top: 16, path: 'M24 16H47L50 22' },
  { top: 65, path: 'M34 70H30L26 65H23' },
  { top: 88, path: 'M47 83L57 88H86' },
];

export function BlockScene({
  running,
  reading,
  onFloor,
  hint,
  step,
  energyFlow,
  gridLimits,
}: BlockProps & {
  running: boolean;
  step: number;
  energyFlow: boolean;
  gridLimits: boolean;
}) {
  const { t, labels, kw, floor } = useBlockLabels();
  return (
    <div className="block-frame">
      <Building {...{ running, reading, step, energyFlow, gridLimits }} />
      <div className="block-scene">
        {reading.groups.map((w, i) => (
          <button
            type="button"
            className="block-band"
            key={floor(i)}
            data-high={gridLimits && w === Math.max(...reading.groups)}
            style={{ top: 66 - i * 14 + '%' }}
            onClick={onFloor}
          >
            <span>
              {floor(i)} · <strong>{kw(w, 'block')}</strong>
            </span>
          </button>
        ))}
        <svg className="block-overlay" viewBox="0 0 110 100" aria-hidden="true">
          {reading.systems.map(({ key, watts }, i) => (
            <g key={key} data-system={key} fill="none" stroke="var(--system-color)">
              <path d={routes[i]!.path} strokeWidth=".35" />
              {energyFlow && watts > 0 && (
                <path
                  d={routes[i]!.path}
                  className="district-flow"
                  strokeWidth=".85"
                  strokeDasharray="2 4.5"
                />
              )}
            </g>
          ))}
        </svg>
        {reading.systems.map(({ key, watts, icon }, i) => (
          <div
            className="block-node"
            key={key}
            data-system={key}
            style={{ top: routes[i]!.top + '%' }}
          >
            <UiIcon name={icon} />
            <span>
              {labels[key]}
              <strong>{kw(watts)}</strong>
            </span>
          </div>
        ))}
        {hint && <div className="block-hint">{t('flatHint')}</div>}
      </div>
    </div>
  );
}
