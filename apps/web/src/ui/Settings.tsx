// SPDX-FileCopyrightText: 2026 Kilovista contributors
// SPDX-License-Identifier: Apache-2.0

import { useId, useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { rememberLanguage, type Language } from '../i18n/language';
import { choices, choose, usePreferences } from '../i18n/preferences';
import { UiIcon } from './UiIcon';
import './Settings.css';

const labels = {
  en: 'English',
  pl: 'Polski',
  EUR: 'EUR',
  USD: 'USD',
  PLN: 'PLN',
  '24': '24 h',
  '12': '12 h',
  metric: '°C · km · 230 V',
  us: '°F · mi · 120 V',
};
function row<T extends keyof typeof labels>(
  title: string,
  values: readonly T[],
  current: T,
  select: (value: T) => void,
) {
  return (
    <fieldset>
      <legend>{title}</legend>
      <div>
        {values.map((value) => (
          <button
            type="button"
            key={value}
            lang={value === 'en' || value === 'pl' ? value : undefined}
            aria-pressed={current === value}
            onClick={() => select(value)}
          >
            {labels[value]}
          </button>
        ))}
      </div>
    </fieldset>
  );
}

export function Settings({ disabled }: { disabled?: boolean }) {
  const { t, i18n } = useTranslation();
  const prefs = usePreferences();
  const [open, setOpen] = useState(false);
  const panelId = useId();
  const root = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const language = i18n.resolvedLanguage === 'pl' ? 'pl' : 'en';

  useEffect(() => {
    if (!open) {
      return;
    }
    const outside = (event: PointerEvent) => {
      if (event.target instanceof Node && !root.current?.contains(event.target)) {
        setOpen(false);
      }
    };
    const escape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        event.stopPropagation();
        setOpen(false);
        trigger.current?.focus();
      }
    };
    document.addEventListener('keydown', escape, true);
    document.addEventListener('pointerdown', outside);
    return () => {
      document.removeEventListener('keydown', escape, true);
      document.removeEventListener('pointerdown', outside);
    };
  }, [open]);

  async function select(next: Language) {
    await i18n.changeLanguage(next);
    rememberLanguage(next);
  }

  return (
    <div
      className="settings-switcher"
      ref={root}
      onBlur={(event) => {
        if (event.relatedTarget && !event.currentTarget.contains(event.relatedTarget)) {
          setOpen(false);
        }
      }}
    >
      <button
        type="button"
        className="settings-trigger"
        disabled={disabled}
        ref={trigger}
        aria-label={t('settings.title') + ' ' + language.toUpperCase()}
        aria-expanded={open}
        aria-controls={open ? panelId : undefined}
        title={t('settings.title')}
        onClick={() => setOpen(!open)}
      >
        <UiIcon name="gear" />
        <span>{language.toUpperCase()}</span>
      </button>
      {open && (
        <div id={panelId} className="settings-list">
          {row(t('settings.language'), ['en', 'pl'], language, (value) => void select(value))}
          {row(t('settings.regional.currency'), choices.currency, prefs.currency, (value) =>
            choose('currency', value),
          )}
          <p>{t('settings.note')}</p>
          {row(t('settings.regional.clock'), choices.clock, prefs.clock, (value) =>
            choose('clock', value),
          )}
          {row(t('settings.regional.units'), choices.units, prefs.units, (value) =>
            choose('units', value),
          )}
        </div>
      )}
    </div>
  );
}
