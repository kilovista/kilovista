// SPDX-FileCopyrightText: 2026 Kilovista contributors
// SPDX-License-Identifier: Apache-2.0

import { useLayoutEffect, useRef } from 'react';
import { UiIcon } from '../../ui/UiIcon';
import { useDisplay } from '../display-clock';
import { comparisonDot, drawDay } from './day-dot';
import { yearEnd } from './case-nurse';
import type { Session } from './use-case';

function paint(
  canvas: HTMLCanvasElement,
  year: string,
  count: number,
  active: number,
  pulse: number,
) {
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    return;
  }
  const style = getComputedStyle(canvas);
  const missed = style.getPropertyValue('--miss') || style.getPropertyValue('--kv-error');
  const columns = Number(style.getPropertyValue('--columns'));
  const rows = Math.ceil(year.length / columns);
  if (canvas.width !== columns * 24) {
    canvas.width = columns * 24;
    canvas.height = rows * 24;
  }
  ctx.setTransform(24, 0, 0, 24, 0, 0);
  ctx.clearRect(0, 0, columns, rows);
  for (let i = 0; i < year.length; i++) {
    const x = (i % columns) + 0.5;
    const y = Math.floor(i / columns) + 0.5;
    if (i < count && year[i] === 'M') {
      comparisonDot(ctx, style, x, y, 'missed', missed);
    } else {
      drawDay(ctx, style, x, y, false, i < count, false);
    }
    if (i === active) {
      ctx.beginPath();
      ctx.arc(x, y, 0.37 + 0.06 * pulse, 0, Math.PI * 2);
      ctx.strokeStyle = style.getPropertyValue('--kv-ink');
      ctx.lineWidth = 0.06 + 0.07 * pulse;
      ctx.stroke();
    }
  }
}

export function NightBoard({ game }: { game: Session }) {
  const {
    choice: { year, details },
    t,
    phase,
    elapsed,
  } = game;
  const canvas = useRef<HTMLCanvasElement>(null);
  const good = useRef<HTMLSpanElement>(null);
  const bad = useRef<HTMLSpanElement>(null);
  const playing = phase === 'play';
  function draw(position: number) {
    const count = Math.floor(year.length * Math.min(1, position / yearEnd));
    const missed = year.slice(0, count).split('M').length - 1;
    good.current!.textContent = t('cases.nurse.good', { n: count - missed });
    bad.current!.textContent = t('cases.nurse.bad', { n: missed });
    const active = playing && position >= yearEnd ? details.night! - 1 : -1;
    paint(canvas.current!, year, count, active, Math.sin(position * 1.25) ** 2);
  }
  useDisplay(draw);
  useLayoutEffect(() => {
    draw(elapsed);
    const resize = () => draw(elapsed);
    window.addEventListener('resize', resize);
    return () => window.removeEventListener('resize', resize);
  });
  return (
    <div className="night-board" data-won={phase === 'result' && game.stars === 3}>
      <b>
        <UiIcon name="moon" />
        {t('cases.nurse.year', { count: year.length })}
      </b>
      <canvas ref={canvas} aria-hidden="true" />
      <span ref={good} />
      <span ref={bad} />
    </div>
  );
}
