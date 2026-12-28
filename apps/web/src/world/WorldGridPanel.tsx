// SPDX-FileCopyrightText: 2026 Kilovista contributors
// SPDX-License-Identifier: Apache-2.0

import { useLiveNumbers } from '../ui/LiveNumber';
import { useTranslation } from 'react-i18next';
import { UiIcon, type UiIconName } from '../ui/UiIcon';
import { clock as time } from '../ui/format';
import { WorldHousePanel } from './WorldHousePanel';
import { loadingTone } from './world-preview';
import type { WorldHouse, WorldRun } from './world-preview';

function GridMetric({
  label,
  value,
  icon,
  tone = 'normal',
  children,
}: {
  label: string;
  value: React.ReactNode;
  icon: UiIconName;
  tone?: ReturnType<typeof loadingTone>;
  children?: React.ReactNode;
}) {
  return (
    <div className="world-metric" data-tone={tone}>
      <dt>
        <UiIcon name={icon} />
        {label}
      </dt>
      <dd>
        <strong>{value}</strong>
        {children}
      </dd>
    </div>
  );
}

type Peaks = Pick<WorldRun, 'eveningPeak' | 'nightPeak'>;
export function PeakTiles({ run, baseline }: { run: Peaks; baseline: Peaks }) {
  const { t } = useTranslation('world');
  const { whole } = useLiveNumbers();
  const higher = run.eveningPeak.ratio >= run.nightPeak.ratio ? 'eveningPeak' : 'nightPeak';
  return (
    <>
      <dl className="world-peaks">
        {(['eveningPeak', 'nightPeak'] as const).map((key) => {
          const peak = run[key];
          const delta = Math.round(peak.ratio * 100) - Math.round(baseline[key].ratio * 100);
          const points = delta < 0 ? '−' + Math.abs(delta) : delta > 0 ? '+' + delta : '0';
          return (
            <div key={key} className="world-peak" data-warning={key === higher}>
              <dt>{t(key)}</dt>
              <dd>
                <span>
                  {t('peakReading', {
                    loading: whole(peak.ratio),
                    time: time(peak.step),
                  })}
                </span>
                {key === higher && <span className="world-sr-only">{t('higherPeak')}</span>}
                {run !== baseline && <strong>{t('delta', { points })}</strong>}
              </dd>
            </div>
          );
        })}
      </dl>
      {run !== baseline && <p className="world-explanation">{t('comparison')}</p>}
    </>
  );
}

function LocalGrid({
  run,
  step,
  gridLimits,
}: {
  run: WorldRun;
  step: number;
  gridLimits: boolean;
}) {
  const { t } = useTranslation('world');
  const { power, load, loading } = useLiveNumbers();
  const evening = { ...run.eveningPeak, label: t('eveningPeak') };
  const night = { ...run.nightPeak, label: t('nightPeak') };
  const peaks = [evening, night];
  const higher = evening.ratio >= night.ratio ? evening : night;
  const next = peaks.find((peak) => peak.step >= step) ?? evening;
  const ratio = run.transformerRatio[step]!;
  const reading = loading(ratio);
  const transformer = t('labelsEstate.transformer');
  return (
    <>
      <h2 id="world-grid-heading">
        <UiIcon name="grid" />
        {t('localGrid')}
      </h2>
      <dl className="world-metrics game-peaks">
        <GridMetric label={t('demand')} value={power(run.demandW[step]!)} icon="load" />
        <GridMetric label={t('labelsEstate.solar')} value={power(run.solarW[step]!)} icon="sun" />
        <GridMetric
          label={transformer}
          tone={loadingTone(gridLimits ? ratio : 0)}
          value={load(ratio, run.transformerRatio)}
          icon="grid"
        >
          <meter
            min={0}
            max={1.2}
            value={ratio}
            aria-label={transformer}
            aria-valuetext={reading}
            data-tone={loadingTone(gridLimits ? ratio : 0)}
          />
        </GridMetric>
        <div
          className="world-metric world-next"
          data-tone={loadingTone(next.ratio)}
          data-warning={next === higher}
        >
          <dt>
            <UiIcon name={next === higher ? 'warning' : 'clock'} />
            {t('nextPeak')}
          </dt>
          <dd>
            <span>{next.label} ·</span> <time>{time(next.step)}</time>
          </dd>
        </div>
      </dl>
    </>
  );
}

export function WorldGridPanel({
  baseline,
  run,
  step,
  gridLimits,
  house,
  recentHouse,
  onBack,
  onSelectHouse,
}: {
  baseline: WorldRun;
  run: WorldRun;
  step: number;
  gridLimits: boolean;
  house: WorldHouse | undefined;
  recentHouse: WorldHouse | undefined;
  onBack: () => void;
  onSelectHouse: (id: number) => void;
}) {
  return (
    <section className="world-panel world-grid" aria-labelledby="world-grid-heading">
      {house ? (
        <WorldHousePanel house={house} run={run} step={step} onBack={onBack} />
      ) : (
        <LocalGrid run={run} step={step} gridLimits={gridLimits} />
      )}
      <PeakTiles run={run} baseline={baseline} />
      {recentHouse && (
        <RecentHouseCard house={recentHouse} onView={() => onSelectHouse(recentHouse.id)} />
      )}
    </section>
  );
}

function RecentHouseCard({ house, onView }: { house: WorldHouse; onView: () => void }) {
  const { t } = useTranslation('world');
  return (
    <div className="world-recent-house">
      <h3>
        <UiIcon name="home" />
        {t('labelsDistrict.house', { number: house.id })}
      </h3>
      {house.hasCar && <span className="world-house-chip">{t('labels.ev')}</span>}
      {house.hasPv && <span className="world-house-chip">{t('labels.solar')}</span>}
      <button type="button" className="world-house-back" onClick={onView}>
        {t('viewHouse')}
      </button>
    </div>
  );
}

export function GridGoals({
  goals,
  level,
}: {
  goals: readonly { label: string; met: boolean }[];
  level: 'district' | 'block';
}) {
  const { t } = useTranslation('world');
  return (
    <div className="district-goals">
      <h2>
        <UiIcon name="target" />
        {t('labels.objectives')}
      </h2>
      {goals.map(({ label, met }) => (
        <p key={label} data-met={met}>
          <span className="world-sr-only">
            {level === 'district'
              ? t(met ? 'labelsDistrict.passed' : 'labelsDistrict.missed')
              : t(met ? 'labelsBlock.met' : 'labelsBlock.missed')}
          </span>
          <span aria-hidden="true">{met ? <UiIcon name="check" /> : '×'}</span>
          {label}
        </p>
      ))}
    </div>
  );
}
