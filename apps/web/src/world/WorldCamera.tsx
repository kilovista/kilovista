// SPDX-FileCopyrightText: 2026 Kilovista contributors
// SPDX-License-Identifier: Apache-2.0

import { useFrame, useThree } from '@react-three/fiber';
import { useLayoutEffect, useRef, type RefObject } from 'react';
import { MathUtils, Vector3, type OrthographicCamera } from 'three';
import { angle, gameAnchors, sites, modelScale } from './game/district-layout';
import type { WorldMood } from './world-mood';
import type { Estate } from './world-preview';
import { estateCentre, estateLots, transformerPosition } from './world-layout';

type Frame = {
  x: number;
  y: number;
  z: number;
  azimuth: number;
  elevation: number;
  zoom: number;
  overview?: boolean;
};
type Flight = { from: Frame; to: Frame; started: number; duration: number };
type Lot = (typeof estateLots)[number];

const flightMs = 600;
const station = new Vector3(transformerPosition[0], 14, transformerPosition[1]);

export function frameFor(width: number, height: number, estate: Estate, lot?: Lot): Frame {
  const orientation = { elevation: 467 * Math.tan(angle), azimuth: Math.PI / 4 };
  if (!lot) {
    return {
      ...orientation,
      x: -5,
      y: 5,
      z: estateCentre[estate],
      zoom: Math.min(width / (estate === 'A' ? 322 : 280), height / (estate === 'A' ? 194 : 171)),
    };
  }
  return {
    ...orientation,
    x: lot.x + 1,
    y: 5,
    z: lot.z + 1,
    zoom: Math.min(width / 35, height / 32),
  };
}

export function moodFrame(
  width: number,
  height: number,
  focus?: WorldMood['focus'],
  right = 0,
  left = 0,
) {
  const w = width - left - right;
  // The phone canvas ends above the controls. Leave room for news at the top.
  // Desktop keeps its playback bar over the bottom of the map.
  const bottom = focus ? 0 : width < 900 ? -30 : 86;
  const h = height - Math.abs(bottom);
  const [x, z] = focus ? sites[focus] : [0, 0];
  const scale = focus ? Math.min(w / 535, h / 500) : Math.min(w / 1036, h / 780);
  const frame = {
    x: (x + (focus ? -78 : 0)) * modelScale,
    z: (z + (focus ? 78 : 0)) * modelScale,
    y: (focus === 'BLOCK' ? 128 : focus ? (width < 900 ? 90 : -36) : 0) * modelScale,
    azimuth: Math.PI / 4,
    elevation: 467 * Math.tan(angle),
    zoom: scale / modelScale,
    overview: true,
  };
  return { frame, right: right - left, bottom };
}

function startFlight(from: Frame | undefined, to: Frame, motion: boolean): Flight | undefined {
  if (!motion || !from) {
    return undefined;
  }
  // The two models have different origins and scales. Approach the destination
  // in its own coordinate system while the outgoing view fades.
  if (!!from.overview !== !!to.overview) {
    const zoom = to.zoom * (to.overview ? 1.16 : 0.84);
    return { from: { ...to, zoom }, to, started: performance.now(), duration: 380 };
  }
  if (from.x === to.x && from.z === to.z && from.zoom === to.zoom) {
    return undefined;
  }
  return { from, to, started: performance.now(), duration: flightMs };
}

function interpolate({ from, to }: Flight, fraction: number): Frame {
  const ease = fraction * fraction * (3 - 2 * fraction);
  return {
    overview: !!to.overview,
    x: MathUtils.lerp(from.x, to.x, ease),
    y: MathUtils.lerp(from.y, to.y, ease),
    z: MathUtils.lerp(from.z, to.z, ease),
    azimuth: MathUtils.lerp(from.azimuth, to.azimuth, ease),
    elevation: MathUtils.lerp(from.elevation, to.elevation, ease),
    zoom: MathUtils.lerp(from.zoom, to.zoom, ease),
  };
}

function placeTag(
  tag: HTMLElement | null,
  position: Vector3,
  view: OrthographicCamera,
  width: number,
  height: number,
) {
  if (tag) {
    const anchor = position.clone().project(view);
    tag.style.left = `${((anchor.x + 1) / 2) * width}px`;
    tag.style.top = `${((1 - anchor.y) / 2) * height}px`;
  }
}

function projectDistrict(
  tags: HTMLElement,
  view: OrthographicCamera,
  width: number,
  height: number,
) {
  tags.removeAttribute('data-settled');
  for (const [site, point] of Object.entries(gameAnchors)) {
    const tag = tags.querySelector<HTMLElement>(`[data-site="${site}"]`);
    placeTag(tag, new Vector3(...point), view, width, height);
  }
}

export function applyFrame(
  view: OrthographicCamera,
  frame: Frame,
  { width, height }: { width: number; height: number },
  estate: Estate | undefined,
  districtTags: HTMLDivElement | null,
  stationTag: HTMLDivElement | null,
  houseTag: HTMLDivElement | null,
  lot: Lot | undefined,
) {
  const { x, y, z, azimuth, zoom } = frame;
  view.position.set(x + 467 * Math.sin(azimuth), y + frame.elevation, z + 467 * Math.cos(azimuth));
  view.lookAt(x, y, z);
  view.zoom = zoom;
  view.updateProjectionMatrix();
  view.updateMatrixWorld();
  if (!estate) {
    if (districtTags) {
      projectDistrict(districtTags, view, width, height);
    }
    return districtTags;
  }
  placeTag(stationTag, station, view, width, height);
  if (lot) {
    placeTag(houseTag, new Vector3(lot.x, 16, lot.z), view, width, height);
    return houseTag;
  }
  return stationTag;
}

function cameraLayout(
  element: HTMLElement,
  width: number,
  height: number,
  estate: Estate | undefined,
  focus: WorldMood['focus'],
  lot?: Lot,
) {
  const { paddingLeft, paddingRight } = getComputedStyle(element);
  const left = Number.parseFloat(paddingLeft);
  const right = Number.parseFloat(paddingRight);
  if (!estate) {
    const layout = moodFrame(width, height, focus, right, left);
    if (element.closest('.case-map')) {
      layout.bottom = 0;
      layout.frame.zoom = Math.min((width - left - right) / 1036, height / 890) / modelScale;
    }
    if (element.inert) {
      // Fill the welcome backdrop. No interactive targets need to stay inside the crop.
      layout.frame.zoom = Math.max(width / 1036, height / 780) / modelScale;
      layout.bottom = 0;
    }
    return layout;
  }
  return {
    frame: frameFor(width - left - right, height - (right ? 86 : 0), estate, lot),
    right: right - left,
    bottom: right ? 86 : 0,
  };
}

// Estate A and the substation sit at the lower edge of the phone map.
// Pan for one alarm, zoom out when the other estate also needs to fit.
function archiveFraming(mood?: WorldMood) {
  const { archiveSite: marker, changed = [] } = mood ?? {};
  const stationOffset = changed.length
    ? 0
    : marker === 'A'
      ? 0.3
      : marker === 'SUBSTATION'
        ? 0.24
        : 0;
  const archiveHeight = changed.includes('A') ? 850 : changed.includes('SUBSTATION') ? 790 : 620;
  return { stationOffset, archiveHeight };
}

// A and the substation share the lower feeder. Pan along it at full width
// unless tags on both feeders need room in the same strip.
function comparisonFraming(changed: WorldMood['changed']) {
  if (!changed?.length) {
    return;
  }
  const lower = changed.filter((site) => site === 'A' || site === 'SUBSTATION').length;
  if (lower === changed.length) {
    return { offset: 1.15, height: 400 };
  }
  return lower ? { offset: 0, height: 850 } : { offset: -0.5, height: 400 };
}

function revealProjectedTags(
  element: HTMLElement | null,
  target: HTMLElement | null,
  size: { width: number; height: number },
  settled: boolean,
) {
  // Fiber can render the new scene at the previous canvas size before ResizeObserver runs.
  if (!element || !target || target.hasAttribute('data-settled')) {
    return;
  }
  if (
    element.clientWidth !== Math.round(size.width) ||
    element.clientHeight !== Math.round(size.height)
  ) {
    target.removeAttribute('data-projected');
    return;
  }
  if (!target.hasAttribute('data-projected')) {
    target.setAttribute('data-projected', 'true');
  }
  if (settled) {
    target.setAttribute('data-settled', 'true');
  }
}

export function WorldCamera({
  mood,
  estate,
  districtTags,
  contextLost,
  houseId,
  motion,
  stationTag,
  houseTag,
  viewport,
}: {
  mood?: WorldMood | undefined;
  estate: Estate | undefined;
  districtTags: RefObject<HTMLDivElement | null>;
  contextLost: boolean;
  houseId: number | undefined;
  motion: boolean;
  stationTag: RefObject<HTMLDivElement | null>;
  houseTag: RefObject<HTMLDivElement | null>;
  viewport: RefObject<HTMLElement | null>;
}) {
  const { camera, size, invalidate } = useThree();
  const projected = useRef<HTMLElement | null>(null);
  const current = useRef<Frame | undefined>(undefined);
  const flight = useRef<Flight | undefined>(undefined);
  const lot = houseId === undefined ? undefined : estateLots[houseId];

  const narrowArchive = mood?.archive && size.width < 900;
  const comparison = size.width < 900 ? comparisonFraming(mood?.changed) : undefined;
  const offset = comparison?.offset ?? 0;
  const span = comparison?.height;
  const { stationOffset, archiveHeight } = archiveFraming(mood);
  const futureAlarm = mood?.extraHomes ? mood.alarm : undefined;
  const focus = mood?.focus ?? (size.width < 900 ? (futureAlarm ?? mood?.hintSite) : undefined);
  const strip = mood?.finaleResult && size.width < 900 && !focus;
  const view = camera as OrthographicCamera;

  useLayoutEffect(() => {
    if (contextLost) {
      flight.current = undefined;
      return;
    }
    const { width, height } = size;
    const layout = cameraLayout(viewport.current!, width, height, estate, focus, lot);
    const to = layout.frame;
    // Keep both projected estate tags above the shop on the short phone map.
    if (narrowArchive) {
      layout.bottom = height * stationOffset;
      to.zoom = Math.min(width / 1036, height / archiveHeight) / modelScale;
    } else if (span) {
      layout.bottom = height * offset;
      to.zoom = Math.min(width / 1036, height / span) / modelScale;
    } else if (strip) {
      layout.bottom = 0;
      to.zoom = width / 1036 / modelScale;
    }

    view.setViewOffset(width, height, layout.right / 2, layout.bottom / 2, width, height);
    flight.current = startFlight(current.current, to, motion);
    const frame = flight.current?.from ?? to;
    projected.current = applyFrame(
      view,
      frame,
      size,
      estate,
      districtTags.current,
      stationTag.current,
      houseTag.current,
      lot,
    );
    projected.current?.removeAttribute('data-settled');
    current.current = frame;
    invalidate();
  }, [
    size,
    focus,
    futureAlarm,
    strip,
    offset,
    span,
    narrowArchive,
    stationOffset,
    archiveHeight,
    contextLost,
    estate,
    districtTags,
    lot,
    motion,
    view,
    stationTag,
    houseTag,
    viewport,
    invalidate,
  ]);

  useFrame(() => {
    const active = flight.current;
    if (active) {
      const progress = Math.min(1, (performance.now() - active.started) / active.duration);
      const frame = interpolate(active, progress);
      applyFrame(
        view,
        frame,
        size,
        estate,
        districtTags.current,
        stationTag.current,
        houseTag.current,
        lot,
      );
      current.current = frame;
      if (progress === 1) {
        flight.current = undefined;
      } else {
        invalidate();
      }
    }

    revealProjectedTags(viewport.current, projected.current, size, !flight.current);
  });
  return null;
}
