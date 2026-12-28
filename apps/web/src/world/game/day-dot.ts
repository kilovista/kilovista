// SPDX-FileCopyrightText: 2026 Kilovista contributors
// SPDX-License-Identifier: Apache-2.0

import type { dot } from './finale-state';

export function drawDay(
  ctx: CanvasRenderingContext2D,
  style: CSSStyleDeclaration,
  x: number,
  y: number,
  bad: boolean,
  revealed: boolean,
  active: boolean,
) {
  bad = revealed && bad;
  ctx.beginPath();
  ctx.arc(x, y, active ? 0.52 : bad ? 0.45 : 0.35, 0, Math.PI * 2);
  ctx.fillStyle = style.getPropertyValue(bad ? '--kv-error' : '--kv-accent');
  if (!revealed) {
    ctx.fillStyle = style.getPropertyValue('--kv-line');
  }
  ctx.fill();
}
export function comparisonDot(
  ctx: CanvasRenderingContext2D,
  style: CSSStyleDeclaration,
  x: number,
  y: number,
  result: ReturnType<typeof dot>,
  missed = style.getPropertyValue('--kv-error'),
) {
  const ring = result === 'missed' || result === 'youOnly';
  ctx.beginPath();
  ctx.arc(x, y, result === 'both' ? 0.28 : ring ? 0.34 : 0.45, 0, Math.PI * 2);
  ctx.fillStyle =
    result === 'both' ? style.getPropertyValue('--kv-muted') : style.getPropertyValue('--kv-focus');
  if (ring) {
    ctx.strokeStyle = result === 'missed' ? missed : style.getPropertyValue('--kv-accent');
    ctx.lineWidth = 0.17;
    ctx.stroke();
  } else {
    ctx.fill();
  }
}
