// SPDX-FileCopyrightText: 2026 Kilovista contributors
// SPDX-License-Identifier: Apache-2.0

import { clock } from '../../ui/format';

import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { UiIcon, type UiIconName } from '../../ui/UiIcon';

export function Star() {
  return <i aria-hidden="true">☆</i>;
}

export function nextCase(entries: Entry[], current?: string) {
  if (current === undefined) {
    return entries.find((e) => e.stars < 3);
  }
  const index = entries.findIndex((e) => e.site === current);
  return [...entries.slice(index + 1), ...entries.slice(0, index)].find(
    (e) => e.site !== 'house' && e.stars < 3,
  );
}

export function Trouble({ children }: { children: ReactNode }) {
  return (
    <div className="case-trouble">
      <UiIcon name="warning" />
      {children}
    </div>
  );
}

export type Entry = {
  title: string;
  stars: number;
  open: () => void;
  icon: UiIconName;
  site: string;
};
export function CaseEntries({
  items,
  pins = false,
  disabled,
}: {
  items: Entry[];
  pins?: boolean;
  disabled: boolean;
}) {
  const { t } = useTranslation('world');
  const next = nextCase(items);
  const buttons = items.map((item) => {
    const { title, site, icon, stars, open } = item;
    const suggested = item === next;
    return (
      <button
        className={pins ? 'case-pin' : 'case-entry'}
        key={site}
        type="button"
        disabled={disabled}
        data-place={site}
        data-next={suggested}
        onClick={open}
        aria-label={pins ? title : undefined}
      >
        <UiIcon name={icon} />
        {(!pins || suggested) && <b>{title}</b>}
        {!pins && (
          <>
            {suggested && <strong>{t('cases.progress.next')}</strong>}
            <Rating stars={stars} />
          </>
        )}
        {(!pins || suggested) && <UiIcon name="chevronRight" />}
      </button>
    );
  });
  return pins ? <div className="case-pins">{buttons}</div> : buttons;
}

function Rating({ stars }: { stars: number }) {
  const { t } = useTranslation('world');
  return stars < 0 ? (
    <span className="case-new">{t('cases.progress.new')}</span>
  ) : (
    <span className="case-score">
      <span aria-hidden="true">
        {'★'.repeat(stars)}
        {'☆'.repeat(3 - stars)}
      </span>
      <span className="world-sr-only">{t('cases.rating.stars', { n: stars })}</span>
    </span>
  );
}
export function CaseTime({ step, sky }: { step: number; sky: 'moon' | 'sun' }) {
  return (
    <div className="case-sun">
      <UiIcon name={sky} />
      {clock(step)}
    </div>
  );
}
