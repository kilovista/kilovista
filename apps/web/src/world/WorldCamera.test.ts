// SPDX-FileCopyrightText: 2026 Kilovista contributors
// SPDX-License-Identifier: Apache-2.0

import { OrthographicCamera, Vector3 } from 'three';
import { expect, it, vi } from 'vitest';
import { gameAnchors, houseSize, representatives, modelScale } from './game/district-layout';
import { applyFrame, districtPins, frameFor, moodFrame } from './WorldCamera';
import { canvasCamera, estateLots, estateCentre } from './world-layout';

it.each(['A', 'B'] as const)('frames all lots of %s between the Start panels', (id) => {
  const width = 1024 * (1 - 0.2 - 0.22);
  const frame = frameFor(width, 632, id);
  const roof = (houseSize.x + houseSize.z) * Math.SQRT1_2 * modelScale * frame.zoom;
  expect(roof).toBeGreaterThanOrEqual(20);
  const view = cameraFor(width, 632, 0, 0);
  applyFrame(view, frame, { width, height: 632 });
  for (const lot of estateLots.slice(0, id === 'A' ? 80 : 60)) {
    const centre = new Vector3(lot.x, 6, lot.z).project(view);
    expect(Math.abs(centre.x) + roof / width).toBeLessThan(1);
    expect(Math.abs(centre.y) + roof / 632).toBeLessThan(1);
  }
});

it.each(['A', 'B'] as const)('frames estate %s and its selected house in district space', (id) => {
  const overview = moodFrame(390, 330).frame;
  const estate = frameFor(390, 464, id);
  expect(estate.zoom * 18).toBeGreaterThan(overview.zoom * modelScale * houseSize.x);
  expect(estate.z).toBe(estateCentre[id]);
  for (const lot of estateLots.slice(0, 20)) {
    const house = frameFor(390, 464, id, lot);
    expect(house.zoom).toBeGreaterThan(estate.zoom);
    expect(Math.abs(house.z - lot.z)).toBeCloseTo(1);
  }
});

const viewports = [
  [390, 464, 0, 0],
  [1024, 570, 264, 264],
  [1440, 699, 272, 312],
] as const;

function cameraFor(width: number, height: number, left: number, right: number) {
  const { near, far } = canvasCamera;
  const camera = new OrthographicCamera(-width / 2, width / 2, height / 2, -height / 2, near, far);
  camera.setViewOffset(width, height, (right - left) / 2, 0, width, height);
  return camera;
}

it.each(viewports)(
  'intersects the ground plane at every canvas corner at width %i',
  (width, height, left, right) => {
    const camera = cameraFor(width, height, left, right);
    const space = width - left - right;
    const frames = [];
    for (const id of ['A', 'B'] as const) {
      frames.push(frameFor(space, height, id));
      for (const lot of estateLots.slice(0, id === 'A' ? 80 : 60)) {
        frames.push(frameFor(space, height, id, lot));
      }
    }
    for (const frame of frames) {
      applyFrame(camera, frame, { width, height });
      for (const [x, y] of [
        [-1, -1],
        [-1, 1],
        [1, -1],
        [1, 1],
      ] as const) {
        const near = new Vector3(x, y, -1).unproject(camera);
        const far = new Vector3(x, y, 1).unproject(camera);
        const t = (near.y + 0.06) / (near.y - far.y);
        expect(t).toBeGreaterThan(0);
        expect(t).toBeLessThan(1);
      }
    }
  },
);

it.each(viewports)(
  'projects all four buttons into the open area at width %i',
  (width, height, gutter, right) => {
    const camera = cameraFor(width, height, gutter, right);
    const tags = document.createElement('div');
    const buttons = Object.entries(gameAnchors).map(([site, point]) => {
      const button = document.createElement('button');
      button.dataset.site = site;
      tags.append(button);
      return { button, point };
    });
    const { frame, bottom } = moodFrame(width, height, undefined, right, gutter);
    camera.setViewOffset(width, height, (right - gutter) / 2, bottom / 2, width, height);
    const lookup = vi.spyOn(tags, 'querySelector');
    const pins = districtPins(tags);
    applyFrame(camera, frame, { width, height }, pins, true);
    for (const { button } of buttons) {
      expect(button.style.translate).not.toBe('');
      expect(button.style.left).toBe('0px');
    }
    applyFrame(camera, frame, { width, height }, pins);
    expect(lookup).toHaveBeenCalledTimes(4);
    for (const { button, point } of buttons) {
      const anchor = new Vector3(...point).project(camera);
      expect(button.style.translate).toBe('');
      const left = Number.parseFloat(button.style.left);
      const top = Number.parseFloat(button.style.top);
      expect(left).toBeCloseTo(((1 + anchor.x) * width) / 2);
      expect(top).toBeCloseTo(((1 - anchor.y) * height) / 2);
      expect(left).toBeGreaterThan(gutter + 50);
      expect(left).toBeLessThan(width - right - 50);
      expect(top).toBeGreaterThan(36);
      expect(top).toBeLessThan(height);
    }
  },
);

it.each([
  [1586, 944, 555],
  [1024, 720, 368],
  [390, 270, 0],
] as const)('fits the game inside the open area at %i by %i', (width, height, right) => {
  const camera = cameraFor(width, height, 0, right);
  const { frame, bottom } = moodFrame(width, height, undefined, right);
  camera.setViewOffset(width, height, right / 2, bottom / 2, width, height);
  applyFrame(camera, frame, { width, height });
  const houses = representatives('A', 0.4).concat(representatives('B', 0.4));
  for (const point of [
    ...Object.values(gameAnchors),
    ...houses.map(({ x, z }) => [x * modelScale, 0, z * modelScale]),
  ]) {
    const p = new Vector3(...point).project(camera);
    expect(p.x).toBeGreaterThan(-1);
    expect(p.x).toBeLessThan(1 - (2 * right) / width);
    expect(Math.abs(p.y)).toBeLessThan(1);
  }
  const span = (houseSize.x + houseSize.z) * Math.SQRT1_2 * modelScale * frame.zoom;
  expect(span).toBeGreaterThanOrEqual(width < 900 ? 18 : 34);
  camera.setViewOffset(width, height, right / 2, 0, width, height);
  for (const [site, point] of Object.entries(gameAnchors)) {
    const focus = site === 'C' ? 'BLOCK' : site === 'station' ? 'SUBSTATION' : (site as 'A' | 'B');
    const close = moodFrame(width, height, focus, right).frame;
    expect(close.zoom).toBeGreaterThan(frame.zoom);
    applyFrame(camera, close, { width, height });
    const p = new Vector3(...point).project(camera);
    expect(Math.abs(p.y)).toBeLessThan(0.8);
    const fraction = ((p.x + 1) * width) / 2 / (width - right);
    expect(fraction).toBeGreaterThan(0.61);
    expect(fraction).toBeLessThan(0.75);
  }
});

it('keeps Estate A above the desktop day panel even without a gutter', () => {
  const frame = moodFrame(1024, 768, 'A', 0).frame;
  expect(frame.y).toBe(moodFrame(1024, 768, 'A', 368).frame.y);
});
