// SPDX-FileCopyrightText: 2026 Kilovista contributors
// SPDX-License-Identifier: Apache-2.0

import { useTranslation } from 'react-i18next';
import { UiIcon } from './UiIcon';
import './Settings.css';

export function Logo({ onHome }: { onHome?: (() => void) | undefined }) {
  const { t } = useTranslation('shell');
  return (
    <a
      className="kv-brand"
      href="/"
      aria-label={`Kilovista, ${t('backToStart').toLowerCase()}`}
      onClick={(event) => {
        if (
          onHome &&
          event.button === 0 &&
          !event.metaKey &&
          !event.ctrlKey &&
          !event.shiftKey &&
          !event.altKey
        ) {
          event.preventDefault();
          onHome();
        }
      }}
    >
      Kilo<span>vista</span>
    </a>
  );
}

export function HeaderExit({
  label,
  icon,
  onClick,
}: {
  label: string;
  icon: 'back' | 'x';
  onClick: () => void;
}) {
  return (
    <button type="button" className="header-exit" aria-label={label} onClick={onClick}>
      <UiIcon name={icon} />
      <span>{label}</span>
    </button>
  );
}
