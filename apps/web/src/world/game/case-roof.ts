// SPDX-FileCopyrightText: 2026 Kilovista contributors
// SPDX-License-Identifier: Apache-2.0

import { MathUtils } from 'three';
import { interpolate } from '../display-clock';
import { seasonalLight } from '../world-light';
import type { Session } from './use-case';

export type Direction = 'EAST' | 'SOUTH' | 'WEST' | 'SPLIT';

export function roofPlan({ data, positions, t }: Session) {
  const directions = data.settings[0]!.values as Direction[];
  const panels = data.settings[1]!.values.map(Number);
  const direction = directions[positions[0]!]!;
  const n = panels[positions[1]!]!;
  const labels = directions.map((key) => t(`cases.roof.${key}`));
  const options = { direction: labels[positions[0]!]!, count: n };
  return { direction, n, labels, panels, options };
}

export function reading(row: number[], position: number) {
  const step = Math.floor(position);
  return interpolate(row[step % row.length]!, row[(step + 1) % row.length]!, position - step);
}

export function houseTurn(direction: Direction) {
  return direction === 'SOUTH' ? 0 : -Math.PI / 2;
}

export function sunDirection(azimuth100: number) {
  const angle = MathUtils.degToRad(azimuth100 / 100);
  return { x: Math.sin(angle), z: -Math.cos(angle) };
}

export function cableFlow(gridW: number, limit: number) {
  return { flow: gridW / limit, arrow: Math.sign(gridW) };
}

export function sample(game: Session, position: number) {
  const i = Math.floor(position) % game.length;
  const f = position - Math.floor(position);

  const azimuth = game.data.facts.azimuth100!;
  const a = azimuth[i]!,
    b = azimuth[(i + 1) % game.length]!;
  return {
    sun: sunDirection(interpolate(a, b < a ? b + 36000 : b, f)),
    grid: reading(game.choice.series.gridW!, position),
    made: reading(game.choice.series.madeW!, position),
    day: seasonalLight('SUMMER', position).daylight,
  };
}
