// SPDX-FileCopyrightText: 2026 Kilovista contributors
// SPDX-License-Identifier: Apache-2.0

import { useLiveNumbers } from '../ui/LiveNumber';
import { TutorialTag } from './game/Tutorial';
import { Canvas } from '@react-three/fiber';
import { useEffect, useMemo, useRef, useState } from 'react';
import type { RefObject } from 'react';
import { useTranslation } from 'react-i18next';
import { SceneErrorBoundary } from './SceneErrorBoundary';
import { WebGlContextStatus, useSceneStatus, webGlAvailable } from './webgl-context';
import { DistrictFallback, DistrictTags, type DistrictProps } from './WorldDistrict';
import type { WorldMood } from './world-mood';
import { Riverside } from './game/Riverside';
import { WorldCamera } from './WorldCamera';
import { WorldHouses } from './WorldHouses';
import { WorldMap, type WorldSceneProps } from './WorldMap';
import { canvasCamera } from './world-layout';
import { loadingTone, type WorldHouse, type Estate, type District } from './world-preview';

const rendererOptions = { alpha: true, antialias: false };
type Scene = WorldSceneProps &
  Pick<DistrictProps, 'onEstate' | 'onBlock' | 'gameTags' | 'backdrop'> & {
    mood?: WorldMood | undefined;
    estate: Estate | undefined;
    district: District | undefined;
  };
type WorldViewportProps = Scene & { running: boolean; viewport: RefObject<HTMLElement | null> };

export function useSceneMotion() {
  const [motion, setMotion] = useState(false);
  useEffect(() => {
    const query = window.matchMedia('(prefers-reduced-motion: reduce)');
    const update = () => setMotion(!query.matches);
    update();
    query.addEventListener('change', update);
    return () => query.removeEventListener('change', update);
  }, []);
  return motion;
}

function FallbackMap(props: Scene) {
  return props.district ? (
    <DistrictFallback {...props} district={props.district} />
  ) : (
    <>
      <WorldMap {...props} />
      {props.tutorial && <TutorialTag night={props.tutorial} />}
    </>
  );
}

function SceneLoading({
  status,
  fallback,
}: {
  status: ReturnType<typeof useSceneStatus>;
  fallback: React.ReactNode;
}) {
  const { t } = useTranslation('world');
  if (status.contextLost) {
    return fallback;
  }
  return status.ready ? null : (
    <output className="world-scene-loading">{t('labelsEstate.loading')}</output>
  );
}

// Reproject the new pin elements even when the canvas size and focus stay the same.
function cameraMode({ district, gameTags, backdrop }: Scene) {
  if (district?.campaignFlow) {
    return 'campaign';
  }
  return backdrop ? 'welcome' : gameTags ? 'cases' : 'free';
}

function WorldRenderer({ viewport, ...props }: WorldViewportProps) {
  const districtTags = useRef<HTMLDivElement>(null);
  const stationTag = useRef<HTMLDivElement>(null);
  const houseTag = useRef<HTMLDivElement>(null);
  const status = useSceneStatus();
  const motion = useSceneMotion();
  const covered = !status.ready || status.contextLost;

  const district = status.contextLost ? undefined : props.district;
  const fallback = <FallbackMap {...props} />;
  const scene = {
    ...props,
    motion: props.running && !status.contextLost && motion,
    onReady: status.onReady,
  };
  return (
    <SceneErrorBoundary fallback={fallback} onError={status.onFailure}>
      <div
        className="world-canvas"
        data-context-lost={status.contextLost}
        data-covered={covered}
        aria-hidden="true"
      >
        <Canvas
          orthographic
          frameloop="demand"
          gl={rendererOptions}
          dpr={1.25}
          camera={canvasCamera}
        >
          <WorldCamera
            key={cameraMode(props)}
            mood={props.mood}
            estate={props.estate}
            districtTags={districtTags}
            viewport={viewport}
            stationTag={stationTag}
            houseTag={houseTag}
            houseId={props.house?.id}
            motion={motion}
            contextLost={status.contextLost}
          />
          <WebGlContextStatus onLostChange={status.setContextLost} />
          {props.mood ? <Riverside {...scene} mood={props.mood} /> : <WorldHouses {...scene} />}
        </Canvas>
      </div>
      <SceneOverlay
        {...props}
        district={district}
        covered={covered}
        districtTags={districtTags}
        stationTag={stationTag}
        houseTag={houseTag}
      />
      <SceneLoading status={status} fallback={fallback} />
    </SceneErrorBoundary>
  );
}

function SceneOverlay({
  districtTags,
  stationTag,
  houseTag,
  covered,
  ...props
}: Scene & {
  districtTags: RefObject<HTMLDivElement | null>;
  stationTag: RefObject<HTMLDivElement | null>;
  houseTag: RefObject<HTMLDivElement | null>;
  covered: boolean;
}) {
  if (props.district) {
    return (
      <div
        key={cameraMode(props)}
        ref={districtTags}
        className="district-projection"
        hidden={covered}
      >
        <DistrictTags {...props} district={props.district} />
      </div>
    );
  }
  if (props.tutorial) {
    return <TutorialTag night={props.tutorial} anchor={houseTag} hidden={covered} />;
  }
  return (
    <WorldSceneTags
      key={props.house?.id ?? props.estate}
      stationTag={stationTag}
      houseTag={houseTag}
      series={props.run.transformerRatio}
      step={props.step}
      house={props.house}
      covered={covered}
      gridLimits={props.gridLimits}
    />
  );
}

function WorldSceneTags({
  stationTag,
  houseTag,
  series,
  step,
  house,
  covered,
  gridLimits,
}: {
  stationTag: RefObject<HTMLDivElement | null>;
  houseTag: RefObject<HTMLDivElement | null>;
  series: readonly number[];
  step: number;
  house: WorldHouse | undefined;
  covered: boolean;
  gridLimits: boolean;
}) {
  const { t } = useTranslation('world');
  const { load } = useLiveNumbers();
  const ratio = series[step]!;
  return (
    <>
      <div
        ref={stationTag}
        className="district-tag world-transformer-tag"
        data-tone={loadingTone(ratio)}
        hidden={covered || !gridLimits || !!house}
      >
        {t('labelsEstate.selections.transformer')}{' '}
        {ratio > 1 && <span className="live-warning">⚠</span>}
        <strong>{load(ratio, series)}</strong>
      </div>
      <div
        ref={houseTag}
        className="district-tag world-house-tag"
        data-tone="normal"
        aria-hidden="true"
        hidden={covered || !house}
      >
        {house && t('labelsDistrict.house', { number: house.id })}
      </div>
    </>
  );
}

export function WorldScene({ viewport, ...props }: WorldViewportProps) {
  const [available] = useState(webGlAvailable);
  const district = props.district;
  const autumn = useMemo<WorldMood | undefined>(() => {
    if (!district || props.mood) {
      return undefined;
    }
    const houses = [...district.A.houses, ...district.B.houses];
    return {
      season: 'AUTUMN',
      panels: houses.filter((house) => house.hasPv).length / houses.length,
      equipment: [],
      added: [],
    };
  }, [district, props.mood]);
  return available ? (
    <WorldRenderer viewport={viewport} {...props} mood={props.mood ?? autumn} />
  ) : (
    <FallbackMap {...props} />
  );
}
