// SPDX-FileCopyrightText: 2026 Kilovista contributors
// SPDX-License-Identifier: Apache-2.0

import { LiveNumber, useLiveNumbers } from '../../ui/LiveNumber';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { useThree, extend } from '@react-three/fiber';
import { useLayoutEffect, useMemo, useState } from 'react';
import { UiIcon } from '../../ui/UiIcon';
import { CaseCanvas } from './CaseCanvas';
import { Path, foliage } from './case-light';
import { Cables } from '../WorldFeeders';
import { Batches } from './Model';
import { anchor, caseCamera, carScale, depth, fit, project } from './case-camera';
import { cable, parking, surroundings } from './forecourt';
import { clock } from '../../ui/format';
import { type Session } from './use-case';
import { isOverload } from './use-case';
import { Trouble, CaseTime } from './CaseParts';
import { Hatchbacks } from './Hatchbacks';
import { carReadings, type CarSession } from './case-cars';

const RoundedBox = extend(RoundedBoxGeometry);
type Props = { game: CarSession };
function Street({ game, ready }: Props & { ready: () => void }) {
  const step = game.phase === 'plan' ? 26 : Math.min(72, game.step);
  const { m, light, sunlight } = useMemo(() => surroundings(step), [step]);
  const next = useMemo(() => surroundings(Math.min(72, step + 1)), [step]);
  const lot = useMemo(() => parking(game.cars), [game.cars]);
  const { camera, size, invalidate } = useThree();
  useLayoutEffect(() => {
    if ('isPerspectiveCamera' in camera) {
      fit(camera, size.width, size.height);
    }
    invalidate();
  }, [camera, size, invalidate]);
  useLayoutEffect(ready, [ready]);
  return (
    <>
      <Path step={step} next={next.light.moonlight} night={light.moonlight} />
      <Batches
        transition={{ step, sunlight: next.sunlight, next: next.m }}
        parts={m}
        sunlight={sunlight}
        treeShader={foliage}
      />
      <group rotation-y={Math.PI / 4} scale={carScale}>
        <Hatchbacks
          step={step}
          next={1 - next.light.moonlight}
          cars={game.cars}
          warm={1 - light.moonlight}
        />
        <Batches
          parts={lot}
          sunlight={1.35}
          solidGeometry={<RoundedBox args={[1, 1, 1, 1, 0.12]} />}
        />
      </group>
      <Cables
        transition={{
          step,
          next: [(game.nextLoad ?? game.load) > game.limit ? 'overload' : 'normal'],
        }}
        paths={cable}
        palette={light.palette}
        width={10}
        period={0.1}
        power={new Float32Array(1)}
        tones={[game.phase !== 'plan' && game.load > game.limit ? 'overload' : 'normal']}
        motion={false}
        energyFlow={false}
        animate={false}
      />
    </>
  );
}

function Tags({ game }: Props) {
  const { phase, cars, number, t } = game;
  const plan = phase === 'plan';
  return (
    <div className="case-tags">
      <div className="case-legend">
        <UiIcon name="car" />
        {t('cases.legend.drivers')}
        <span>{t('cases.legend.needs')}</span>
      </div>
      {cars.map(({ id, needWh, departure, present, percent, charging }, i) => (
        <div className="bay-tag" data-active={charging} key={id} style={anchor(i, 0, 30)}>
          <b>{id}</b>
          {plan ? (
            <>
              <time>{clock(departure, true)}</time>
              <strong>{number(needWh)} kWh</strong>
            </>
          ) : (
            <strong>
              {charging && <UiIcon name="bolt" />}
              <LiveNumber size="100%">{present ? percent + '%' : '—'}</LiveNumber>
            </strong>
          )}
          <div>
            <div style={{ width: (plan ? needWh / 500 : percent) + '%' }} />
          </div>
        </div>
      ))}
    </div>
  );
}

function Marks({ game }: Props) {
  const { cars, cause, t, number } = game;
  const focus = cause?.subject ?? 6;
  return cars.map(({ id, ready, needWh }, i) => {
    const delivered = number(cause ? cars[i]!.energy : cars[i]!.deliveredWh);
    return (
      <div
        className="bay-mark"
        key={id}
        data-focus={focus === id}
        data-good={ready && (!cause || focus !== id)}
        style={anchor(i, 0, -61)}
      >
        {focus === id && (
          <strong>
            {t('cases.legend.car', { n: id })} · {delivered}
            {!ready && ' / ' + number(needWh)} kWh
          </strong>
        )}
        <b>{ready ? '✓' : '!'}</b>
      </div>
    );
  });
}

function Connection({ game }: Props) {
  const { t, phase, cause, load } = game;
  const { power } = useLiveNumbers();
  const plan = phase === 'plan',
    result = phase === 'result';
  if (result && !isOverload(cause?.key)) {
    return null;
  }
  return (
    <div
      className="case-box"
      style={project(170, 77, depth(330))}
      data-over={!plan && (load > game.limit || result)}
    >
      <UiIcon name={plan ? 'transformer' : 'bolt'} />
      {plan ? (
        <span>
          {t('cases.building.flats')}
          <br />
          <strong>{t('cases.building.limit')}</strong>
        </span>
      ) : (
        power(load, 'case', game.limit)
      )}
    </div>
  );
}
export default function CaseScene({ game: session }: { game: Session }) {
  const game = carReadings(session);
  const { t, phase, cars } = game;
  const [camera] = useState(caseCamera);
  const plan = phase === 'plan',
    result = phase === 'result';
  return (
    <section className="case-view" aria-label={t('block')} data-mode={phase}>
      <div className="case-window">
        <CaseCanvas camera={camera} icon="transformer">
          {(ready) => <Street game={game} ready={ready} />}
        </CaseCanvas>
        <div className="case-frame">
          <Connection key={phase} game={game} />
          {result && !isOverload(game.cause?.key) ? (
            <Marks game={game} />
          ) : (
            cars.map(({ id }, i) => (
              <b key={id} className="bay-number" style={anchor(i, -37, -55)}>
                {id}
              </b>
            ))
          )}
        </div>
        {plan && <Trouble>{t('cases.trouble')}</Trouble>}
        {result && <CaseTime sky={game.sky} step={game.step} />}
      </div>
      {!result && <Tags game={game} />}
    </section>
  );
}
