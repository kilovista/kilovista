// SPDX-FileCopyrightText: 2026 Kilovista contributors
// SPDX-License-Identifier: Apache-2.0

import { useRef } from 'react';
import { interpolate, useDisplay } from '../display-clock';
import type { Session } from './use-case';

type Props = { game: Session; value: number; next: number | undefined; unit: '°C' | 'kW' };

export function Sample({ game, value, next, unit }: Props) {
  const ref = useRef<HTMLSpanElement>(null);
  const format = (sample: number) =>
    unit === '°C' ? game.units.temperature(sample / 100) : game.fixed(sample / 1000, 2) + ' kW';
  useDisplay((position) => {
    if (game.phase === 'play' && ref.current) {
      const text = format(interpolate(value, next ?? value, position - game.step));
      if (ref.current.textContent !== text) {
        ref.current.textContent = text;
      }
    }
  });
  return (
    <span key={game.phase} ref={ref}>
      {format(value)}
    </span>
  );
}
