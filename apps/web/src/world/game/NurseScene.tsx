// SPDX-FileCopyrightText: 2026 Kilovista contributors
// SPDX-License-Identifier: Apache-2.0

import { useThree } from '@react-three/fiber';
import { useLayoutEffect, useMemo, useRef } from 'react';
import { MathUtils, type OrthographicCamera, type ShaderMaterial } from 'three';
import { UiIcon } from '../../ui/UiIcon';
import { useDisplay } from '../display-clock';
import { CaseCanvas } from './CaseCanvas';
import { Trouble } from './CaseParts';
import { clock } from '../../ui/format';
import { type Session } from './use-case';
import { Batches } from './Model';
import { FleetParts } from './Hatchbacks';
import { novemberLeaves } from './bakery-model';
import { cableVertex } from './roof-cable';
import { garden, grove, lead, ribbon, vehicle, view } from './nurse-model';
import { nightSample, yearEnd } from './case-nurse';
import { NightBoard } from './NightBoard';
import './NurseScene.css';

type Props = { game: Session };
type Reading = ReturnType<typeof nightSample>;

function Cable({ flow, playing }: { flow: number; playing: boolean }) {
  const shape = useMemo(() => ribbon(), []);
  const material = useRef<ShaderMaterial>(null);
  const uniforms = useMemo(
    () => ({ arrow: { value: 0 }, offset: { value: 0 }, halfLength: { value: shape.length / 2 } }),
    [shape],
  );
  useLayoutEffect(() => {
    material.current!.uniforms.arrow!.value = flow;
    material.current!.uniforms.offset!.value = 0;
  }, [flow]);
  useDisplay((position) => {
    if (playing && flow && material.current) {
      material.current.uniforms.offset!.value = position * 4.8;
    }
  });
  return (
    <group position={shape.centre} quaternion={shape.rotation}>
      <mesh rotation-z={shape.angle} renderOrder={3}>
        <planeGeometry args={[shape.length + 6, 10]} />
        <shaderMaterial
          ref={material}
          transparent
          depthWrite={false}
          depthTest={false}
          uniforms={uniforms}
          vertexShader={cableVertex}
          fragmentShader={lead}
        />
      </mesh>
    </group>
  );
}

function light(now: Reading) {
  return 1 - MathUtils.smoothstep(now.step ?? 40, 16, 34);
}
function frame(lens: OrthographicCamera, width: number, height: number, wide: boolean) {
  const target = view(wide);
  lens.position.copy(target.position);
  lens.quaternion.copy(target.quaternion);
  lens.zoom = Math.min(width / target.right, height / target.top) / 2;
  lens.updateProjectionMatrix();
}
function House({ game, ready }: { game: Session; ready: () => void }) {
  const { camera, size, invalidate } = useThree();
  const house = useMemo(() => garden(), []);
  const trees = useMemo(() => grove(), []);
  const wide = game.phase !== 'plan';
  const now = nightSample(game);
  const from = light(now);
  const to = light(nightSample(game, game.elapsed + 1));
  useLayoutEffect(() => {
    // The phone canvas extends behind the tag, keeping the house in the upper 88%.
    const phone = wide && window.matchMedia('(width < 1024px)').matches;
    frame(camera as OrthographicCamera, size.width, size.height * (phone ? 88 / 112 : 1), wide);
    invalidate();
    ready();
  }, [camera, invalidate, size, ready, wide]);
  const cars = useMemo(() => [{ ...vehicle, charging: now.flow !== 0 }], [now.flow]);
  return (
    <>
      <Batches
        parts={house}
        sunlight={0.66 + 0.6 * from}
        transition={{ step: game.elapsed, sunlight: 0.66 + 0.6 * to }}
      />
      <Batches
        parts={trees}
        treeShader={novemberLeaves}
        sunlight={0.24 + 0.55 * from}
        transition={{ step: game.elapsed, sunlight: 0.24 + 0.55 * to }}
      />
      <FleetParts wall customLead warm={0.22} cars={cars} />
      <Cable flow={now.flow} playing={game.phase === 'play'} />
    </>
  );
}

function Battery({ game, now }: { game: Session; now: Reading }) {
  const { data, t, number, phase } = game;
  const capacity = useMemo(
    () => Math.max(...data.choices.flatMap((c) => c.series.batteryWh!)),
    [data],
  );
  const width = (wh: number) => (100 * wh) / capacity + '%';
  const bar = useRef<HTMLDivElement>(null);
  const value = useRef<HTMLElement>(null);
  const preview = phase === 'plan' || game.elapsed < yearEnd;
  const label = preview ? 'cases.nurse.reserve' : 'cases.nurse.chargeNow';
  const format = (row: Reading) => {
    if (preview) {
      return row.keep + ' kWh';
    }
    const need = row.need === undefined ? '' : ' / ' + number(row.need);
    return number(row.wh!) + need + ' kWh';
  };
  useDisplay((position) => {
    if (phase === 'play' && bar.current && value.current) {
      const row = nightSample(game, position);
      bar.current.style.width = width(row.wh!);
      value.current.textContent = format(row);
    }
  });
  return (
    <div className="nurse-battery" data-short={now.short && game.stars !== 3}>
      <UiIcon name="battery" />
      {t(now.called ? 'cases.nurse.call' : label)}
      <strong ref={value}>{format(now)}</strong>
      <div className="load-bar">
        <div ref={bar} style={{ width: width(now.wh!) }} />
        <span style={{ left: width(now.keep * 1000) }} />
        {now.need !== undefined && <span style={{ left: width(now.need) }} />}
      </div>
    </div>
  );
}

function Tags({ game }: Props) {
  const now = nightSample(game);
  const { t, phase, choice } = game;
  const limit = game.data.goals[1]!.limit;
  return (
    <>
      <HouseTags game={game} now={now} />
      {now.wh !== undefined && <Battery key={phase} game={game} now={now} />}
      {now.kw !== undefined && (
        <div className="nurse-battery" data-over="true">
          <UiIcon name="bolt" />
          <strong>
            {game.fixed(now.kw, 1)} / {limit} kW
          </strong>
        </div>
      )}
      {phase === 'plan' && <Trouble>{t('cases.nurse.trouble')}</Trouble>}
      {now.night !== undefined && (
        <div className="case-sun">
          <UiIcon name="moon" />
          <span>
            {t('cases.nurse.night', { n: now.night })} · <time>{clock(now.step!)}</time>
          </span>
        </div>
      )}
      {phase === 'play' && now.called && (
        <output className="world-sr-only">
          {game.units.distance(choice.details.distanceKm!)} · {formatCall(game, now)}
        </output>
      )}
    </>
  );
}

function HouseTags({ game, now }: Props & { now: Reading }) {
  const { t, phase, elapsed } = game;
  const showFeed = now.flow < 0 && (phase === 'plan' || elapsed >= yearEnd);
  return (
    <div className="case-frame">
      {showFeed && (
        <div className="case-tag nurse-feed">
          <UiIcon name="plug" />
          {t('cases.nurse.feed')}
        </div>
      )}
      {now.short && game.stars !== 3 && <div className="nurse-outline" />}
      {now.called && phase === 'play' && (
        <div className="nurse-ring">
          <UiIcon name="phone" />
        </div>
      )}
    </div>
  );
}

function formatCall(game: Session, now: Reading) {
  return game.t('cases.nurse.call') + ' ' + game.number(now.wh!) + ' kWh';
}

export default function NurseScene({ game }: Props) {
  return (
    <section
      className="case-view case-full nurse-view"
      data-mode={game.phase}
      aria-label={game.t('cases.nurse.place')}
    >
      <div className="case-window">
        <CaseCanvas icon="cross">{(ready) => <House game={game} ready={ready} />}</CaseCanvas>
        <Tags game={game} />
      </div>
      {game.phase !== 'plan' && <NightBoard game={game} />}
    </section>
  );
}
