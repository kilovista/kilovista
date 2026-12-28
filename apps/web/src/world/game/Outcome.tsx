// SPDX-FileCopyrightText: 2026 Kilovista contributors
// SPDX-License-Identifier: Apache-2.0

import type { ComponentProps, ReactNode, Ref } from 'react';
import { useTranslation } from 'react-i18next';
import { UiIcon } from '../../ui/UiIcon';
import { PrimaryButton } from '../../ui/PrimaryButton';
import './Outcome.css';

function units(text: string) {
  return text.replace(
    /(\d) (?=(?:kWh?|Wh?|°[CF]|km|mi|AM|PM|A|V|PLN|zł|€|\$|%)(?!\p{L}))/gu,
    '$1\u00a0',
  );
}

type VerdictProps = {
  ref: Ref<HTMLHeadingElement>;
  won: boolean;
  title: string;
  stars?: number;
  total?: number;
  line: string;
};
export function Verdict({ ref, won, title, stars, total, line }: VerdictProps) {
  const { t } = useTranslation('world');
  const rated = stars !== undefined && total !== undefined;
  return (
    <div className="outcome-verdict" data-won={won}>
      <h2
        tabIndex={-1}
        ref={ref}
        aria-label={rated ? title + ', ' + t('outcome.stars', { stars, total }) : title}
      >
        {title}
        {rated && (
          <span aria-hidden="true" data-compact={total > 3}>
            {total > 3 ? (
              t('game.clock.season', { n: stars, total }) + ' ★'
            ) : (
              <>
                {'★'.repeat(stars)}
                <span>{'☆'.repeat(total - stars)}</span>
              </>
            )}
          </span>
        )}
      </h2>
      {units(line)}
    </div>
  );
}

type GoalProps = {
  season?: boolean;
  state: 'ok' | 'no' | 'plain';
  name: string;
  value: string;
  why?: string | undefined;
};
export function GoalRow({ season, state, name, value, why }: GoalProps) {
  const { t } = useTranslation('world');
  const ok = state === 'ok';
  return (
    <div className="outcome-row" data-state={state}>
      {state !== 'plain' && (
        <>
          <UiIcon name={ok ? 'check' : 'x'} />
          <span className="world-sr-only">
            {season
              ? t(ok ? 'game.campaign.met' : 'game.campaign.unmet')
              : t(ok ? 'cases.rating.earned' : 'cases.rating.missed')}
          </span>
        </>
      )}
      <b>{name}</b>
      <span className="outcome-value">{units(value)}</span>
      {why && <div className="outcome-cause">{units(why)}</div>}
    </div>
  );
}

export function Hint({
  label,
  children,
  done,
}: {
  done?: boolean;
  label: string;
  children: string;
}) {
  const { t } = useTranslation('world');
  return (
    <div className="outcome-hint" id="outcome-hint" data-done={done}>
      {done && <span className="world-sr-only">{t('game.campaign.done')}</span>}
      <UiIcon name={done ? 'check' : 'bulb'} />
      <div>
        <b>{label}:</b> {units(children)}
      </div>
    </div>
  );
}

export function Ways({
  primary,
  children,
}: {
  primary: ComponentProps<typeof PrimaryButton>;
  children: ReactNode;
}) {
  return (
    <div className="outcome-ways">
      <PrimaryButton {...primary} />
      <div>{children}</div>
    </div>
  );
}
