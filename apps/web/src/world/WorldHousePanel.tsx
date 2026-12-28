// SPDX-FileCopyrightText: 2026 Kilovista contributors
// SPDX-License-Identifier: Apache-2.0

import { LiveNumber, useLiveNumbers } from '../ui/LiveNumber';
import { useTranslation } from 'react-i18next';
import { UiIcon, type UiIconName } from '../ui/UiIcon';
import { clock as time, supply } from '../ui/format';
import { houseReading, loadingTone, worldStep } from './world-preview';
import type { WorldHouse, WorldRun } from './world-preview';

function HouseMetric({
  label,
  value,
  icon,
}: {
  label: React.ReactNode;
  value: React.ReactNode;
  icon: UiIconName;
}) {
  return (
    <div className="world-house-metric">
      <dt>
        <UiIcon name={icon} />
        {label}
      </dt>
      <dd>{value}</dd>
    </div>
  );
}

export function WorldHousePanel({
  house,
  run,
  step,
  onBack,
}: {
  house: WorldHouse;
  run: WorldRun;
  step: number;
  onBack: () => void;
}) {
  const { t } = useTranslation('world');
  const { power, decimal, cost: formatCost, load } = useLiveNumbers();
  const { car, pvW, baseW, chargingW, netW, cost } = houseReading(run, house.id, step);
  const feederRatio = run.feederRatios[house.feeder]![step]!;
  const solar = t('labels.solar');
  return (
    <>
      <button type="button" className="world-house-back" onClick={onBack}>
        {t('labelsEstate.backEstate')}
      </button>
      <div className="world-house-title">
        <h2 id="world-grid-heading">{t('labelsDistrict.house', { number: house.id })}</h2>
        {house.hasCar && <span className="world-house-chip">{t('labels.ev')}</span>}
        {house.hasPv && <span className="world-house-chip">{solar}</span>}
      </div>
      <h3 className="world-house-time">
        {t('atTime', { time: '' }).trim()} <time data-minute>{time(step)}</time>
      </h3>
      <dl className="world-house-readings game-peaks">
        <HouseMetric label={solar} value={power(pvW, 'house')} icon="sun" />
        <HouseMetric label={t('householdLoad')} value={power(baseW, 'house')} icon="home" />
        <HouseMetric
          label={t('labelsEstate.charging')}
          value={power(chargingW, 'house')}
          icon="car"
        />
        <HouseMetric
          label={
            <span className="grid-direction">
              <span aria-hidden={netW < 0}>{t('labels.gridImport')}</span>
              <span aria-hidden={netW >= 0}>{t('labels.gridExport')}</span>
            </span>
          }
          value={power(Math.abs(netW), 'house')}
          icon="grid"
        />
      </dl>
      <div className="world-house-summary">
        {car && (
          <p className="world-house-ready" data-ready={car.ready}>
            <UiIcon name={car.ready ? 'check' : 'warning'} />
            {car.ready
              ? t('carReady', { time: time(worldStep(car.departure), true) })
              : t('carShort', {
                  energy: decimal(car.shortWh / 1000),
                  time: time(worldStep(car.departure), true),
                })}
          </p>
        )}
        <dl>
          <HouseMetric
            label={t('connectionNow')}
            value={<LiveNumber size={supply(20000)}>{supply(Math.abs(netW))}</LiveNumber>}
            icon="grid"
          />
          <HouseMetric label={t('costToday')} value={formatCost(cost)} icon="cost" />
        </dl>
      </div>
      <p className="world-house-feeder" data-tone={loadingTone(feederRatio)}>
        {t('houseFeeder', { number: house.feeder + 1, loading: '' }).trim()}{' '}
        {load(feederRatio, run.feederRatios[house.feeder]!)}
      </p>
    </>
  );
}
