// SPDX-FileCopyrightText: 2026 Kilovista contributors
// SPDX-License-Identifier: Apache-2.0

import { useRef } from 'react';
import { useDisplay, useMinutes } from './display-clock';
import { Slider } from '../ui/Slider';
import { useTranslation } from 'react-i18next';
import { UiIcon } from '../ui/UiIcon';
import { clock as time } from '../ui/format';
import { worldInstant, worldStepCount } from './world-preview';

const gameTicks = Array.from({ length: 5 }, (_, i) => (i * worldStepCount) / 4);

export function WorldTimeline({
  locked = false,
  instant = worldInstant,
  step,
  playing,
  onToggle,
  onScrub,
}: {
  locked?: boolean;
  instant?: typeof worldInstant;
  step: number;
  playing: boolean;
  onToggle?: (() => void) | undefined;
  onScrub: (step: number) => void;
}) {
  const { t } = useTranslation('world');
  useMinutes(locked ? undefined : step);
  const thumb = useRef<HTMLDivElement>(null);
  useDisplay((position) => {
    thumb.current?.style.setProperty('--position', (100 * position) / (worldStepCount - 1) + '%');
  });
  const again = step === worldStepCount - 1;
  return (
    <section
      className={locked ? 'world-panel world-timeline game-locked' : 'world-panel world-timeline'}
      aria-label={t('timeline')}
    >
      {onToggle && (
        <button type="button" className="world-play" onClick={onToggle}>
          <UiIcon name={again ? 'refresh' : playing ? 'pause' : 'play'} />
          <span className="world-sr-only">
            {again
              ? t('game.clock.again')
              : t(playing ? 'labelsDistrict.pause' : 'labelsDistrict.play')}
          </span>
        </button>
      )}
      <div className="world-time-track">
        <Slider
          thumbRef={thumb}
          ticks={12}
          disabled={locked}
          min={0}
          max={worldStepCount - 1}
          value={step}
          aria-label={t('timeline')}
          aria-valuetext={time(step)}
          onChange={(event) => onScrub(event.currentTarget.valueAsNumber)}
        />
        <div className="world-ticks game-ticks" aria-hidden="true">
          {gameTicks.map((tick) => (
            <span key={tick}>{time(tick, true)}</span>
          ))}
        </div>
      </div>
      <time className="world-time" dateTime={instant(step)}>
        {time(step)}
      </time>
    </section>
  );
}
