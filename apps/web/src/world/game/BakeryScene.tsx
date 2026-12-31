// SPDX-FileCopyrightText: 2026 Kilovista contributors
// SPDX-License-Identifier: Apache-2.0

import { useThree } from '@react-three/fiber';
import { useMemo, useLayoutEffect, useRef } from 'react';
import { MathUtils, type OrthographicCamera, type ShaderMaterial } from 'three';
import { UiIcon } from '../../ui/UiIcon';
import { useDisplay } from '../display-clock';
import { seasonalLight } from '../world-light';
import { clock } from '../../ui/format';
import { type Session } from './use-case';
import { CaseCanvas } from './CaseCanvas';
import { Trouble } from './CaseParts';
import { order, bakerySample, vanResult } from './case-bakery';
import { Batches } from './Model';
import { lights, shop, yard, novemberLeaves } from './bakery-model';
import { Vans } from './Vans';
import { cableVertex } from './roof-cable';
import { bakeryCable } from './bakery-cable';
import './BakeryScene.css';

type Props = { game: Session };
type Reading = ReturnType<typeof bakerySample>;
const departure = 68; // 05:00 from Warsaw noon.

function zoom(width: number, height: number) {
  return Math.min(width / 192, height / 176);
}

export function frame(view: OrthographicCamera, width: number, height: number) {
  view.position.set(82, 265, 337);
  view.lookAt(0, 12, 11);
  view.zoom = zoom(width, height);
  view.updateProjectionMatrix();
}

function Feed({ game, now }: Props & { now: Reading }) {
  const invalidate = useThree((state) => state.invalidate);
  const peak = useMemo(
    () =>
      Math.max(
        1,
        ...game.data.facts.bakeryW!,
        ...game.data.choices.flatMap((c) => c.series.vansW!),
      ),
    [game.data],
  );
  const wire = useRef<ShaderMaterial>(null);
  const uniforms = useMemo(
    () => ({ shop: { value: 0 }, vans: { value: 0 }, offset: { value: 0 } }),
    [],
  );
  function draw(row: Reading) {
    if (!wire.current) {
      return;
    }
    const u = wire.current.uniforms;
    u.shop!.value = row.shop / peak;
    u.vans!.value = row.vans / peak;
    u.offset!.value = game.phase === 'play' ? row.step * 1.5 : 0;
    invalidate();
  }
  useLayoutEffect(() => draw(now));
  useDisplay((position) => {
    if (game.phase === 'play') {
      draw(bakerySample(game, position));
    }
  });
  return (
    <mesh position={[0, 2.9, 29]} rotation-x={-Math.PI / 2} renderOrder={2}>
      <planeGeometry args={[131, 80]} />
      <shaderMaterial
        ref={wire}
        transparent
        depthWrite={false}
        uniforms={uniforms}
        vertexShader={cableVertex}
        fragmentShader={bakeryCable}
      />
    </mesh>
  );
}

function lighting({ step, oven }: Reading, peak: number) {
  const { daylight } = seasonalLight('AUTUMN', step);
  return {
    sunlight: 0.58 + daylight * 0.85 - 0.32 * MathUtils.smoothstep(step, 40, 58) * (1 - daylight),
    lamps: 1 - MathUtils.smoothstep(daylight, 0.12, 0.65),
    heat: Math.sqrt(oven / peak),
  };
}

function departureState(game: Session, step: number) {
  const full = game.scores[1]!.earned;
  const due = step >= departure;
  const leaving =
    due &&
    full &&
    game.phase === 'play' &&
    step < departure + 4 &&
    !window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
  return { leaving, short: due && !full, gone: due && full && !leaving };
}

// Travel one visible height along the road to clear the lower edge even at this camera tilt.
export function departureDistance(width: number, height: number) {
  return height / zoom(width, height);
}

function Street({ game, ready }: Props & { ready: () => void }) {
  const { size, camera, invalidate } = useThree();
  const store = useMemo(() => shop(), []);
  const { m, alert, shade } = useMemo(() => yard(), []);
  const { lamps, heat } = useMemo(() => lights(), []);
  const now = bakerySample(game, game.step);
  const peak = Math.max(1, ...game.data.facts.ovenW!);
  const from = lighting(now, peak);
  const to = game.phase === 'play' ? lighting(bakerySample(game, game.step + 1), peak) : from;
  const transition = { step: now.step, sunlight: to.sunlight };
  const { short, gone, leaving } = departureState(game, now.step);
  useLayoutEffect(() => {
    frame(camera as OrthographicCamera, size.width, size.height);
    invalidate();
    ready();
  }, [camera, invalidate, ready, size]);
  return (
    <>
      <Batches parts={store} sunlight={from.sunlight} transition={transition} />
      <Batches
        parts={m}
        treeShader={novemberLeaves}
        sunlight={from.sunlight}
        transition={transition}
      />
      <Batches parts={lamps} transition={{ ...transition, lights: [from.lamps, to.lamps] }} />
      <Batches parts={heat} transition={{ ...transition, lights: [from.heat, to.heat] }} />
      <group visible={short}>
        <Batches parts={alert} />
      </group>
      <Feed game={game} now={now} />
      <group visible={now.step < departure || short}>
        <Batches parts={shade} />
      </group>
      <Vans
        distance={departureDistance(size.width, size.height)}
        charging={now.vans > 0}
        gone={gone}
        departing={leaving ? departure : undefined}
      />
    </>
  );
}

function deliveryText(game: Session, end: boolean, progress: (row: Reading) => string) {
  if (game.phase === 'plan' || (end && game.scores[1]!.earned)) {
    return () => game.t('cases.bakery.deadline');
  }
  if (end) {
    const result = vanResult(game);
    return () => result;
  }
  return progress;
}

function Readings({ game }: Props) {
  const { t, number, data, phase } = game;
  const now = bakerySample(game, game.step);
  const limit = order(game);
  const scale = Math.max(1, ...data.settings[1]!.values.map(Number)) * 1000;
  const needed = useMemo(
    () => Math.max(...data.choices.map((c) => c.series.vansWh!.at(-1)!)),
    [data],
  );
  const meter = useRef<HTMLDivElement>(null);
  const bakery = useRef<HTMLSpanElement>(null);
  const vans = useRef<HTMLSpanElement>(null);
  const value = useRef<HTMLElement>(null);
  const amber = useRef<HTMLDivElement>(null);
  const bar = useRef<HTMLDivElement>(null);
  const plan = phase === 'plan';
  const power = (row: Reading) => number(row.total) + ' / ' + limit + ' kW';
  const progress = (row: Reading) => number(row.energy) + ' / ' + number(needed) + ' kWh';
  const ovens = (row: Reading) => t('cases.bakery.place') + ' · ' + number(row.shop) + ' kW';
  const end = now.step >= departure;
  const delivery = deliveryText(game, end, progress);
  const width = (w: number) => (100 * w) / scale + '%';
  const share = (row: Reading) => (row.total > 0 ? (100 * row.shop) / row.total + '%' : '0%');
  useDisplay((position) => {
    if (
      phase !== 'play' ||
      !value.current ||
      !bakery.current ||
      !vans.current ||
      !meter.current ||
      !bar.current ||
      !amber.current
    ) {
      return;
    }
    const row = bakerySample(game, position);
    value.current.textContent = power(row);
    bakery.current.textContent = ovens(row);
    vans.current.textContent = delivery(row);
    meter.current.dataset.over = String(row.total > limit * 1000);
    bar.current.style.width = width(row.total);
    amber.current.style.width = share(row);
  });
  return (
    <>
      <div className="case-tag oven-tag" data-alert={!plan && now.shop >= 10000}>
        <UiIcon name="heat" />
        <span ref={bakery}>{plan ? t('cases.bakery.ovens') : ovens(now)}</span>
      </div>
      <div className="bakery-bottom">
        <div className="case-tag vans-tag" data-alert={end && !game.scores[1]!.earned}>
          <UiIcon name={plan || end ? 'van' : 'battery'} />
          <span ref={vans}>{delivery(now)}</span>
        </div>
        <div className="bakery-meter" ref={meter} data-over={now.total > limit * 1000}>
          <UiIcon name="bolt" />
          <b>{t('cases.bakery.meter')} · </b>
          <time data-minute={phase === 'play' || undefined}>{clock(now.step)}</time>
          <strong ref={value}>{power(now)}</strong>
          <div className="bakery-scale">
            <div ref={bar} style={{ width: width(now.total) }}>
              <div ref={amber} style={{ width: share(now) }} />
            </div>
            <span style={{ left: width(limit * 1000) }} />
          </div>
        </div>
      </div>
    </>
  );
}
export default function BakeryScene({ game }: Props) {
  return (
    <section
      className="case-view case-full bakery-view"
      data-mode={game.phase}
      aria-label={game.t('cases.bakery.place')}
    >
      <div className="case-window">
        <CaseCanvas icon="bread">{(ready) => <Street game={game} ready={ready} />}</CaseCanvas>
        <Readings game={game} key={game.phase} />
        {game.phase === 'plan' && <Trouble>{game.t('cases.bakery.trouble')}</Trouble>}
      </div>
    </section>
  );
}
