// SPDX-FileCopyrightText: 2026 Kilovista contributors
// SPDX-License-Identifier: Apache-2.0

import { useLayoutEffect, useRef } from 'react';
import { useTranslation } from 'react-i18next';
import { PrimaryButton } from '../../ui/PrimaryButton';
import { UiIcon } from '../../ui/UiIcon';
import type { useGame } from './use-game';

export function Welcome({ game }: { game: ReturnType<typeof useGame> }) {
  const { t } = useTranslation('world');
  const heading = useRef<HTMLHeadingElement>(null);
  useLayoutEffect(() => heading.current?.focus({ preventScroll: true }), []);
  const loading = game.status === 'loading';
  return (
    <section className="welcome" aria-labelledby="world-heading">
      <h1 id="world-heading" ref={heading} tabIndex={-1}>
        {t('riverside')}
      </h1>
      <strong>{t('welcome.line')}</strong>
      <p>{t('welcome.who')}</p>
      <ol>
        {(['plan', 'play', 'win'] as const).map((step, i) => (
          <li key={step}>
            <div className="welcome-art">
              {i === 2 && (
                <span>
                  <UiIcon name="star" />
                  <UiIcon name="star" />
                  <UiIcon name="star" />
                </span>
              )}
              <img fetchPriority="high" alt="" src={`/welcome-${i}.webp`} />
            </div>
            <div>
              <h2>{t(`welcome.${step}`)}</h2>
              {t(`welcome.${step}First`)}
              <br />
              {t(`welcome.${step}Last`)}
            </div>
            {i !== 2 && (
              <span className="welcome-next">
                <UiIcon name="chevronRight" />
                <UiIcon name="chevronRight" />
              </span>
            )}
          </li>
        ))}
      </ol>
      <PrimaryButton icon="play" disabled={loading} onClick={game.tutorial}>
        {t('welcome.house')}
      </PrimaryButton>
      <footer>
        <button type="button" disabled={loading} onClick={() => void game.autumn()}>
          {game.status === 'start' ? t('welcome.year') : t(`game.${game.status}`)}
        </button>
        {game.reopened && (
          <button type="button" onClick={game.dismiss}>
            {t('backToStart', { ns: 'shell' })}
          </button>
        )}
      </footer>
    </section>
  );
}
