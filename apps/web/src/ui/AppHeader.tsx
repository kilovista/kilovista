// SPDX-FileCopyrightText: 2026 Kilovista contributors
// SPDX-License-Identifier: Apache-2.0

import { useTranslation } from 'react-i18next';
import type { ComponentProps, ReactNode } from 'react';
import { UiIcon, type UiIconName } from './UiIcon';
import { HeaderExit, Logo } from './HeaderControls';
import { Settings } from './Settings';
import { clock as clockText } from './format';
import './Shell.css';

type Breadcrumb = Readonly<{ label: string; href?: string }>;

type AppHeaderProps = Readonly<{
  settingsDisabled?: boolean;
  breadcrumbs?: readonly Breadcrumb[];
  place?: string;
  title?: { id: string; icon: UiIconName; label: string };
  children?: ReactNode;
  exit?: ComponentProps<typeof HeaderExit>;
  onHome?: () => void;
  clock?: Readonly<{ instant: string; step: number }>;
}>;

export function AppHeader({
  settingsDisabled,
  breadcrumbs,
  clock,
  onHome,
  place,
  title,
  children,
  exit,
}: AppHeaderProps) {
  const { t } = useTranslation('shell');
  return (
    <header className="kv-header">
      {!exit && (
        <a
          className="kv-skip-link"
          href="#main-content"
          onClick={(event) => {
            if (onHome) {
              event.preventDefault();
              document.getElementById('main-content')?.focus();
            }
          }}
        >
          {t('skipToContent')}
        </a>
      )}
      <Logo onHome={onHome} />
      <span className="kv-divider" aria-hidden="true" />
      {breadcrumbs ? (
        <nav className="kv-breadcrumb" aria-label={t('breadcrumb')}>
          <ol>
            {breadcrumbs.map((item, index) => (
              <li className={index === 0 ? 'kv-place' : undefined} key={`${index}-${item.label}`}>
                {item.href ? (
                  <a href={item.href}>{item.label}</a>
                ) : (
                  <span aria-current={index === breadcrumbs.length - 1 ? 'page' : undefined}>
                    {item.label}
                  </span>
                )}
              </li>
            ))}
          </ol>
        </nav>
      ) : title || !exit ? (
        <span className="kv-place">{place ?? t('riverside', { ns: 'world' })}</span>
      ) : (
        <h1 className="kv-place" id="world-heading">
          {place}
        </h1>
      )}
      {title && (
        <>
          <span className="kv-divider" aria-hidden="true" />
          <h1 className="kv-title" id={title.id}>
            <UiIcon name={title.icon} />
            {title.label}
          </h1>
        </>
      )}
      {children}
      <div className="kv-actions">
        {clock && (
          <div className="kv-clock">
            <time dateTime={clock.instant} aria-label={t('sceneTime')}>
              {clockText(clock.step)}
            </time>
          </div>
        )}
        {exit && <HeaderExit {...exit} />}
        <Settings disabled={settingsDisabled} />
      </div>
    </header>
  );
}
