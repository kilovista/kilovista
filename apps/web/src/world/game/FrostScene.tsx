// SPDX-FileCopyrightText: 2026 Kilovista contributors
// SPDX-License-Identifier: Apache-2.0

import { useThree } from '@react-three/fiber';
import { useLayoutEffect, useMemo, useRef } from 'react';
import { OrthographicCamera, Vector3, type Group } from 'three';
import { UiIcon } from '../../ui/UiIcon';
import { CaseCanvas } from './CaseCanvas';
import { useDisplay } from '../display-clock';
import { isOverload, type Session } from './use-case';
import { Trouble, CaseTime } from './CaseParts';
import { Batches } from './Model';
import { Sample } from './CaseSample';
import { winter } from './frost-model';

import './FrostScene.css';

function cameraFor(width: number, height: number) {
  const camera = new OrthographicCamera(-width / 2, width / 2, height / 2, -height / 2, 1, 700);
  camera.position.set(105, 128, 154);
  camera.lookAt(1, 17, 4);
  camera.zoom = Math.min(width / 110, height / 101);
  camera.updateProjectionMatrix();
  camera.updateMatrixWorld();
  return camera;
}

const reference = cameraFor(110, 101);
function polygon(points: number[][]) {
  return points
    .map(([x, y, z]) => {
      const p = new Vector3(x, y, z).project(reference);
      return [(1 + p.x) * 55, (1 - p.y) * 50.5].join(',');
    })
    .join(' ');
}
const facade = polygon([
  [-24, 30, 22],
  [24, 30, 22],
  [24, 52, 0],
  [24, 30, -22],
  [24, 6, -22],
  [24, 6, 22],
  [-24, 6, 22],
]);
const meter = polygon([
  [49, 15, 37],
  [49, 15, 29],
  [59, 15, 29],
  [59, 2, 29],
  [59, 2, 37],
  [49, 2, 37],
]);

type Props = { game: Session };
function at({ choice, phase, frame, cause }: Session) {
  // Preview the front at 17:00. Temperatures end the preceding interval,
  // while power describes the interval starting here. Only a street loss
  // needs that interval's pump in the verdict. Other results show the last run.
  const step = phase === 'plan' ? 20 : frame;
  const { airC100, wallC100, pumpW, loadW } = choice.series;
  const end = Math.max(0, step - 1);
  return {
    step,
    air: airC100![end]!,
    walls: wallC100![end]!,
    pump: pumpW![phase === 'result' && !isOverload(cause?.key) ? end : step] ?? 0,
    airNext: airC100![step],
    wallsNext: wallC100![step],
    load: loadW![step],
  };
}

function Cottage({ game, ready }: Props & { ready: () => void }) {
  const { step, walls, pump, wallsNext } = at(game);
  const { size, camera, invalidate } = useThree();
  const rotor = useRef<Group>(null);
  const now = useMemo(() => winter(step, walls, pump), [step, walls, pump]);
  const next = useMemo(
    () => winter(step + 1, wallsNext ?? walls, pump),
    [step, wallsNext, walls, pump],
  );
  useLayoutEffect(() => {
    (camera as OrthographicCamera).copy(cameraFor(size.width, size.height));
    invalidate();
    ready();
  }, [camera, size, ready, invalidate]);
  useDisplay((position) => {
    if (rotor.current && pump > 0 && game.phase === 'play') {
      rotor.current.rotation.z = -position * 2;
    }
  });
  return (
    <>
      <Batches
        parts={now.m}
        sunlight={now.sunlight}
        transition={{ step, sunlight: next.sunlight, next: next.m }}
      />
      <group position={[38.5, 8.5, 33.2]}>
        <mesh>
          <circleGeometry args={[3.9, 32]} />
          <meshBasicMaterial color={0x15233c} />
        </mesh>
        <group ref={rotor}>
          {[0, 1, 2].map((n) => (
            <mesh key={n} rotation-z={(n * Math.PI) / 3} position-z={0.1}>
              <boxGeometry args={[1.1, 6.4, 0.2]} />
              <meshBasicMaterial color={pump ? 0x56cae5 : 0x72829c} />
            </mesh>
          ))}
        </group>
        <mesh position-z={0.3}>
          <circleGeometry args={[1, 16]} />
          <meshBasicMaterial color={0xc6def9} />
        </mesh>
      </group>
    </>
  );
}

function ThermalTags({ game }: Props) {
  const { phase, t, cause } = game;
  const { step, air, airNext, walls, wallsNext } = at(game);
  const result = phase === 'result';
  const alert = result && !!cause && !isOverload(cause.key);
  return (
    <>
      {!result && step >= 20 && (
        <div className="case-tag frost-tag front">
          <UiIcon name="snow" />
          {t('cases.frost.tags.front')}
        </div>
      )}
      <div className="case-tag frost-tag air" data-alert={alert}>
        <UiIcon name="thermometer" />
        {t('cases.frost.tags.air')}
        <Sample game={game} value={air} next={airNext} unit="°C" />
      </div>
      {!result && (
        <div className="case-tag frost-tag walls" data-alert="true">
          <UiIcon name="heat" />
          {t('cases.frost.tags.walls')}
          <Sample game={game} value={walls} next={wallsNext} unit="°C" />
        </div>
      )}
    </>
  );
}
export default function FrostScene({ game }: Props) {
  const { t, phase, cause, fixed } = game;
  const { load } = at(game);
  const result = phase === 'result';
  const street = isOverload(cause?.key);
  return (
    <section
      className="case-view case-full frost-view"
      aria-label={t('cases.frost.title')}
      data-mode={phase}
    >
      <div className="case-window">
        <CaseCanvas icon="home">{(ready) => <Cottage game={game} ready={ready} />}</CaseCanvas>
        <div className="case-frame">
          {result && cause && (
            <svg viewBox="0 0 110 101" aria-hidden="true" className="frost-outline">
              <polygon points={street ? meter : facade} />
            </svg>
          )}
          <ThermalTags game={game} />
          {result && street && (
            <div className="case-tag frost-tag meter" data-alert="true">
              <UiIcon name="bolt" />
              {fixed(load! / 1000, 2)} kW
            </div>
          )}
        </div>
        {phase === 'plan' && <Trouble>{t('cases.frost.trouble')}</Trouble>}
        {result && <CaseTime sky={game.sky} step={game.step} />}
      </div>
    </section>
  );
}
