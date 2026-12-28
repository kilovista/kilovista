// SPDX-FileCopyrightText: 2026 Kilovista contributors
// SPDX-License-Identifier: Apache-2.0

import { PerspectiveCamera, Vector3 } from 'three';
import { angle } from './district-layout';

const width = 620,
  height = 570,
  horizon = 300,
  distance = 2550;
export const bayX = (i: number) => ((i % 4) - 1.5) * 109 - 5;
export const bayZ = (i: number) => depth(408 + Math.floor(i / 4) * 102);
export const carScale = 2;
export const carZ = (i: number) => bayZ(i) - 2.7 * carScale;

export function depth(y: number) {
  return (y - horizon) / (Math.sin(angle) + (y - horizon) / distance);
}
// Two-point perspective. A level camera keeps the verticals parallel. Shift the
// frustum down so the tower base falls just below the middle of the frame.
export function caseCamera() {
  const camera = new PerspectiveCamera();
  camera.position.set(distance * Math.SQRT1_2, Math.tan(angle) * distance, distance * Math.SQRT1_2);
  camera.rotation.y = Math.PI / 4;
  camera.updateMatrixWorld();
  return camera;
}
export function fit(camera: PerspectiveCamera, w: number, h: number) {
  const zoom = Math.min(w / width, h / height);
  const halfWidth = w / (2 * zoom * 0.95 * distance);
  const halfHeight = h / (2 * zoom * Math.cos(angle) * distance);
  const shift = -Math.tan(angle) + (horizon - height / 2) / (distance * Math.cos(angle));
  camera.projectionMatrix.makePerspective(
    -halfWidth,
    halfWidth,
    shift + halfHeight,
    shift - halfHeight,
    1,
    6500,
  );
  camera.projectionMatrixInverse.copy(camera.projectionMatrix).invert();
}
const frame = caseCamera();
fit(frame, width, height);
export function project(x: number, y: number, z: number) {
  const p = new Vector3(x, y, z).applyAxisAngle(new Vector3(0, 1, 0), Math.PI / 4).project(frame);
  return { left: (1 + p.x) * 50 + '%', top: (1 - p.y) * 50 + '%' };
}
export function anchor(i: number, x: number, z: number) {
  return project(bayX(i) + x, 2, bayZ(i) + z);
}
