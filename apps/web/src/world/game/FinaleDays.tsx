// SPDX-FileCopyrightText: 2026 Kilovista contributors
// SPDX-License-Identifier: Apache-2.0

import {
  useCallback,
  useEffect,
  useEffectEvent,
  useLayoutEffect,
  useId,
  useRef,
  useState,
  type PointerEvent,
} from 'react';
import { useTranslation } from 'react-i18next';
import { Verdict } from './Outcome';
import { SeasonIcon } from './WorldGame';
import type { Controller } from './use-finale';

import { drawDay, comparisonDot } from './day-dot';
import { dot, seasons } from './finale-state';
// One unit per cell. Each quadrant starts with a three-unit heading.
const width = 52,
  height = 27;
function seasonalPoint(i: number) {
  const cell = Math.floor(i / 4);
  return [
    (i % 2) * 27 + (cell % 25) + 0.5,
    Math.floor((i % 4) / 2) * 14 + 3.5 + Math.floor(cell / 25),
  ] as const;
}
function seasonalIndex(x: number, y: number) {
  const col = Math.floor(x),
    row = Math.floor(y);
  if (
    col < 0 ||
    col >= width ||
    row < 0 ||
    row >= height ||
    col % 27 >= 25 ||
    row % 14 < 3 ||
    row % 14 >= 13
  ) {
    return;
  }
  return (((row % 14) - 3) * 25 + (col % 27)) * 4 + Math.floor(col / 27) + Math.floor(row / 14) * 2;
}
function Rail({ safe, limits }: { safe: number; limits: number[] }) {
  return (
    <div className="future-rail">
      {limits.map((limit, i) => {
        const start = limits[i - 1] ?? 0;
        const share = Math.min(1, Math.max(0, (safe - start) / (limit - start)));
        return (
          <div key={limit}>
            <span data-current={share > 0 && share < 1} style={{ width: 100 * share + '%' }} />
            <b>
              <i>{safe >= limit ? '★' : '☆'}</i>
              {limit}
            </b>
          </div>
        );
      })}
    </div>
  );
}
// Give each end 0.8 seconds and the middle 800 days 4.4 seconds.
export function revealed(elapsed: number) {
  if (elapsed < 800) {
    return Math.floor(elapsed / 8);
  }
  if (elapsed < 5200) {
    return 100 + Math.floor((elapsed - 800) / 5.5);
  }
  return Math.min(1000, 900 + Math.floor((elapsed - 5200) / 8));
}
function useCount(ctrl: Controller) {
  const [count, set] = useState(0);
  const playing = ctrl.trial.phase === 'play';
  const tick = useEffectEvent((n: number) => {
    if (n >= 1000) {
      ctrl.complete();
      return;
    }
    set(n);
    // Sample days 1, 250, 499 and 748 so the map holds each season for about 1.5 seconds.
    ctrl.show(Math.min(3, Math.floor(Math.max(0, n - 1) / 249)));
  });
  useEffect(() => {
    if (!playing) {
      return;
    }
    let last = performance.now(),
      elapsed = 0,
      id = 0;
    function draw(now: number) {
      if (!document.hidden) {
        elapsed += Math.max(0, now - last);
      }
      last = now;
      tick(revealed(elapsed));
      id = requestAnimationFrame(draw);
    }
    function reset() {
      last = performance.now();
    }
    document.addEventListener('visibilitychange', reset);
    id = requestAnimationFrame(draw);
    return () => {
      cancelAnimationFrame(id);
      document.removeEventListener('visibilitychange', reset);
    };
  }, [playing]);
  return playing ? count : 1000;
}
export function Dots({ ctrl, count }: { ctrl: Controller; count: number }) {
  const s = ctrl.trial;
  return (
    <DayBoard
      count={count}
      days={s.summary!.days}
      other={ctrl.rival.state?.answer?.rivalDays}
      done={s.phase === 'result'}
      inspect={ctrl.inspect}
      number={s.number}
    />
  );
}
type BoardProps = {
  comparison?: boolean;
  days: string;
  other?: string;
  count?: number;
  done?: boolean;
  number?: number;
  inspect?: (n: number) => void;
  layout?: { cells: number[]; positions: number[] };
  gold?: number[];
};
function comparisonResult(i: number | undefined, days: string, other?: string, gold?: number[]) {
  if (gold?.includes((i ?? -1) + 1)) {
    return 'rivalOnly';
  }
  return other && i !== undefined ? dot(days[i]!, other[i]!) : undefined;
}
function useLayout(layout: BoardProps['layout']) {
  const width = layout ? 40 : 52,
    height = layout ? 25 : 27;
  const point = useCallback(
    (i: number) => {
      if (!layout) {
        return seasonalPoint(i);
      }
      const c = layout.positions[i]!;
      return [Math.floor(c / 25) + 0.5, (c % 25) + 0.5] as const;
    },
    [layout],
  );
  function indexAt(x: number, y: number) {
    if (!layout) {
      return seasonalIndex(x, y);
    }
    if (x >= 0 && y >= 0 && x < 40 && y < 25) {
      return layout.cells[Math.floor(x) * 25 + Math.floor(y)];
    }
  }

  return { width, height, point, indexAt };
}
function moveBy(key: string, x: number, y: number, field: boolean) {
  const moves: Record<string, number[]> = {
    ArrowLeft: [field || x % 27 !== 0.5 ? -1 : -3, 0],
    ArrowRight: [field || x % 27 !== 24.5 ? 1 : 3, 0],
    ArrowDown: [0, field || y % 14 !== 12.5 ? 1 : 5],
    ArrowUp: [0, field || y % 14 !== 3.5 ? -1 : -5],
  };
  return moves[key];
}
function useBoardCanvas(
  { days, other, count = 1000, done, layout, gold }: BoardProps,
  at: number | undefined,
  point: ReturnType<typeof useLayout>['point'],
  width: number,
  height: number,
) {
  const start = useRef<number>(undefined);
  const ref = useRef<HTMLCanvasElement>(null);
  useLayoutEffect(() => {
    const canvas = ref.current;
    const ctx = canvas?.getContext('2d');
    if (!canvas || !ctx) {
      return;
    }
    const style = getComputedStyle(canvas);
    const began = (start.current ??= performance.now());
    let frame = 0;
    const animate = layout && !matchMedia('(prefers-reduced-motion: reduce)').matches;
    function paint(ctx: CanvasRenderingContext2D) {
      const progress = animate ? Math.min(1, (performance.now() - began) / 900) : 1;
      ctx.setTransform(24, 0, 0, 24, 0, 0);
      ctx.clearRect(0, 0, width, height);
      for (let i = 0; i < days.length; i++) {
        let [x, y] = point(i);
        if (progress < 1) {
          const [sx, sy] = seasonalPoint(i);
          x += ((sx * 40) / 52 - x) * (1 - progress);
          y += ((sy * 25) / 27 - y) * (1 - progress);
        }
        const active = done ? at === i : i === count - 1;
        const result = comparisonResult(i, days, other, gold);
        if (result) {
          comparisonDot(ctx, style, x, y, result);
        } else {
          drawDay(ctx, style, x, y, days[i] !== '.', i < count, active);
        }
        if (active) {
          ctx.strokeStyle = style.getPropertyValue('--kv-ink');
          ctx.lineWidth = 0.2;
          ctx.stroke();
        }
      }
      if (progress < 1) {
        frame = requestAnimationFrame(() => paint(ctx));
      }
    }
    paint(ctx);
    return () => cancelAnimationFrame(frame);
  }, [at, count, days, done, other, layout, gold, width, height, point]);

  return ref;
}
function useDayLabel({ days, other, comparison, gold }: BoardProps) {
  const { t } = useTranslation('world');
  function result(i: number) {
    if (gold?.includes(i + 1)) {
      return t('years.rescued');
    }
    if (!other) {
      return t(days[i] === '.' ? 'future.safe' : 'future.unsafe');
    }
    const k = dot(days[i]!, other[i]!);
    return comparison ? t(`years.${k}`) : t(`rival.${k}`);
  }
  return (i: number) =>
    [t(`game.seasons.${seasons[i % 4]!}`), t('game.clock.day', { n: i + 1 }), result(i)].join(
      ' · ',
    );
}
function usePicker(
  number: number | undefined,
  { width, height, indexAt }: ReturnType<typeof useLayout>,
) {
  const [at, select] = useState<number | undefined>(number ? number - 1 : undefined);
  const [lens, zoom] = useState<{ left: number; top: number }>();

  function pick(e: PointerEvent<HTMLButtonElement>) {
    const rect = e.currentTarget.getBoundingClientRect();
    const i = indexAt(
      ((e.clientX - rect.left) * width) / rect.width,
      ((e.clientY - rect.top) * height) / rect.height,
    );
    if (i === undefined) {
      return;
    }
    select(i);
    if (e.pointerType === 'touch') {
      zoom({
        left: Math.max(0, Math.min(innerWidth - 220, e.clientX - 110)),
        top: e.clientY < 155 ? e.clientY + 20 : e.clientY - 155,
      });
    }
    return i;
  }

  return { at, select, lens, zoom, pick };
}
export function DayBoard({
  days,
  other,
  comparison,
  count = 1000,
  done = true,
  number,
  inspect,
  layout,
  gold,
}: BoardProps) {
  const { t } = useTranslation('world');
  const directions = useId();
  const touch = useRef<{ id: number; started: number }>(undefined);
  const board = useLayout(layout);
  const { width, height, point, indexAt } = board;

  const { at, select, lens, zoom, pick } = usePicker(number, board);
  const name = useDayLabel({ days, other, comparison, gold });
  const ref = useBoardCanvas({ days, other, count, done, layout, gold }, at, point, width, height);
  function hint() {
    if (at !== undefined) {
      return name(at);
    }
    return !other && !layout && /[^.]/.test(days) ? t('future.hint') : null;
  }
  const current = at ?? layout?.cells[0] ?? 0;
  return (
    <>
      <div className="future-board">
        {!layout &&
          seasons.map((season) => (
            <b key={season}>
              <SeasonIcon season={season} />
              {t(`game.seasons.${season}`)}
            </b>
          ))}
        <canvas ref={ref} width={width * 24} height={height * 24} aria-hidden="true" />
        {done && inspect && (
          <span className="world-sr-only" id={directions}>
            {t('future.navigation')}
          </span>
        )}
        {done && inspect && (
          <button
            type="button"
            className="future-picker"
            onClick={(e) => {
              if (e.detail === 0) {
                inspect(current + 1);
              }
            }}
            aria-label={name(current)}
            aria-describedby={directions}
            aria-keyshortcuts="ArrowLeft ArrowRight ArrowUp ArrowDown Enter Space"
            onFocus={() => select(current)}
            onBlur={() => {
              if (layout) {
                select(undefined);
              }
            }}
            onPointerLeave={(e) => {
              if (
                e.pointerType !== 'touch' &&
                (layout || document.activeElement !== e.currentTarget) &&
                !e.buttons
              ) {
                select(undefined);
              }
            }}
            onPointerDown={(e) => {
              if (e.pointerType === 'touch') {
                touch.current = { id: e.pointerId, started: performance.now() };
              }
              e.currentTarget.setPointerCapture(e.pointerId);
              pick(e);
            }}
            onPointerMove={(e) => {
              if (e.pointerType === 'mouse' || e.buttons) {
                pick(e);
              }
            }}
            onContextMenu={(e) => {
              if (touch.current) {
                e.preventDefault();
              }
            }}
            onPointerCancel={() => {
              touch.current = undefined;
              zoom(undefined);
            }}
            onPointerUp={(e) => {
              const i = pick(e);
              const held =
                e.pointerType === 'touch' &&
                (!touch.current ||
                  touch.current.id !== e.pointerId ||
                  performance.now() - touch.current.started >= 450);
              touch.current = undefined;
              zoom(undefined);
              if (!held && i !== undefined) {
                inspect(i + 1);
              }
            }}
            onKeyDown={(e) => {
              const [x, y] = point(current);
              const move = moveBy(e.key, x, y, !!layout);
              if (move) {
                e.preventDefault();
                select(indexAt(x + move[0]!, y + move[1]!) ?? current);
              }
            }}
          />
        )}
        {lens && <Lens {...{ lens, current, point, indexAt, days, other, gold }} />}
      </div>
      <div className="future-hint" aria-live="polite">
        {done ? (
          hint()
        ) : (
          <>
            <span>● {t('future.safe')}</span> <em>● {t('future.unsafe')}</em> ●{' '}
            {t('future.waiting')}
          </>
        )}
      </div>
    </>
  );
}
export function FinaleDays({ ctrl }: { ctrl: Controller }) {
  const { t } = useTranslation('world');
  const { trial: s } = ctrl;
  const count = useCount(ctrl);
  const safe = s.summary!.days.slice(0, count).split('.').length - 1;
  const limits = s.rules.starLimits;
  const result = s.phase === 'result';
  const stars = s.summary!.stars;
  const score = t('future.total', { n: safe, days: t('future.days', { count: safe }) });
  function line() {
    if (safe === 1000) {
      return t('years.perfect');
    }
    if (!stars) {
      return score + ' ' + t('future.first', { n: limits[0] });
    }
    if (stars === 3) {
      return score + ' ' + t('future.highest');
    }
    return t(stars === 1 ? 'future.secondStar' : 'future.thirdStar', {
      score,
      n: limits[stars]! - safe,
    });
  }
  return (
    <>
      {result ? (
        <div data-safe={safe}>
          <Verdict
            ref={null}
            won={stars > 0}
            stars={stars}
            total={3}
            title={t(stars ? 'outcome.won' : 'outcome.lost')}
            line={line()}
          />
          {ctrl.rival.failed && <output>{t('rival.failed')}</output>}
        </div>
      ) : (
        <h2 tabIndex={-1} className="future-score">
          <strong>{safe}</strong>
          {t('future.days', { count: safe })}
        </h2>
      )}
      <div className="game-row future-gap">
        <i>{!result && t('game.clock.day', { n: count + ' / 1000' })}</i>
        {s.best !== undefined && (
          <b>
            {t('future.best')} · {s.best}
          </b>
        )}
      </div>
      <Rail limits={limits} safe={safe} />
      <Dots ctrl={ctrl} count={count} />
    </>
  );
}

function Lens({
  lens,
  current,
  point,
  indexAt,
  days,
  other,
  gold,
}: BoardProps &
  Pick<ReturnType<typeof useLayout>, 'point' | 'indexAt'> & {
    lens: { left: number; top: number };
    current: number;
  }) {
  return (
    <div className="future-lens" style={lens}>
      {Array.from({ length: 15 }, (_, j) => {
        const [x, y] = point(current);
        const i = indexAt(x + (j % 5) - 2, y + Math.floor(j / 5) - 1);
        return (
          <span
            key={j}
            data-dot={comparisonResult(i, days, other, gold)}
            data-safe={i !== undefined && days[i] === '.'}
          >
            {i !== undefined && (other && other[i] !== '.' ? '○' : '●')}
          </span>
        );
      })}
    </div>
  );
}
