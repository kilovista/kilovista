// SPDX-FileCopyrightText: 2026 Kilovista contributors
// SPDX-License-Identifier: Apache-2.0

import { useLiveNumbers } from '../ui/LiveNumber';
import { useTranslation } from 'react-i18next';
import { UiIcon } from '../ui/UiIcon';
import { clock as time } from '../ui/format';
import { GridGoals, PeakTiles } from './WorldGridPanel';
import { DistrictMap } from './DistrictMap';
import { loadingTone, type District, type Estate } from './world-preview';

type Reading = { district: District; step: number };

export type DistrictProps = Reading & {
  backdrop?: boolean;
  gameTags?: React.ReactNode;
  onBlock: () => void;
  onEstate: (estate: Estate) => void;
  energyFlow: boolean;
  gridLimits: boolean;
};

export function DistrictFallback(props: DistrictProps) {
  return (
    <div className="district-frame">
      <div className="district-map">
        <DistrictMap {...props} />
        <DistrictTags {...props} />
      </div>
    </div>
  );
}

export function DistrictTags({
  gameTags,
  backdrop,
  district,
  step,
  onBlock,
  onEstate,
  gridLimits,
}: DistrictProps) {
  const { t } = useTranslation('world');
  const { load, loading } = useLiveNumbers();
  if (backdrop) {
    return null;
  }
  if (gameTags) {
    return gameTags;
  }
  const sites = [
    { id: 'A', series: district.A.transformerRatio, click: () => onEstate('A') },
    { id: 'B', series: district.B.transformerRatio, click: () => onEstate('B') },
    {
      id: 'station',
      series: district.substationRatio,
      click: () => document.getElementById('world-grid-heading')?.focus(),
    },
    { id: 'C', series: district.blockRatio, click: onBlock },
  ] as const;
  return sites.map(({ id, series, click }) => {
    const value = series[step]!;
    const estate = id === 'A' || id === 'B' ? id : undefined;
    const label = estate ? t('estateName', { estate }) : t(id === 'C' ? 'block' : 'station');
    const reading = loading(value);
    const tone = loadingTone(gridLimits ? value : 0);
    return (
      <button
        key={id}
        type="button"
        className="district-tag"
        aria-label={label + ' ' + reading}
        data-site={id}
        data-tone={tone}
        onClick={click}
      >
        <span>{label}</span>
        <small>{id === 'station' ? t('game.shortStation') : id}</small>
        <strong>
          {tone === 'overload' && <UiIcon name="warning" />}
          {load(value, series)}
        </strong>
        {estate && (
          <span className="game-homes">
            {t('game.homes', { n: district[estate].houses.length })}
          </span>
        )}
      </button>
    );
  });
}

export function DistrictPanel({ district, baseline, step }: Reading & { baseline: District }) {
  const { t } = useTranslation('world');
  const { load, loading } = useLiveNumbers();
  const assets = [
    { label: t('station'), name: t('station'), series: district.substationRatio },
    {
      label: t('estateName', { estate: 'A' }),
      name: t('transformerName', { estate: 'A' }),
      series: district.A.transformerRatio,
    },
    {
      label: t('estateName', { estate: 'B' }),
      name: t('transformerName', { estate: 'B' }),
      series: district.B.transformerRatio,
    },
    { label: t('block'), name: t('labelsDistrict.connection'), series: district.blockRatio },
  ];
  const next = district.substationRatio.findIndex(
    (_, i) => i >= step && assets.some((a) => (a.series[i] ?? 0) >= 1),
  );
  const warning = next < 0 ? undefined : assets.find((a) => (a.series[next] ?? 0) >= 1);
  const goals = [
    { label: t('limit'), met: district.substationRatio[step]! < 1 },
    { label: t('ready'), met: district.carsReady === district.cars },
  ];
  return (
    <section className="world-panel world-grid district-grid" aria-labelledby="world-grid-heading">
      <h2 id="world-grid-heading" tabIndex={-1}>
        <UiIcon name="grid" />
        {t('labelsDistrict.gridHealth')}
      </h2>
      <dl className="game-peaks">
        {assets.map(({ name, label, series }) => {
          const ratio = series[step]!;
          const reading = loading(ratio);
          return (
            <div key={name} data-tone={loadingTone(ratio)}>
              <dt title={name}>{label}</dt>
              <dd>
                <strong>{load(ratio, series)}</strong>
                <meter
                  className="world-sr-only"
                  min={0}
                  max={1.2}
                  value={ratio}
                  aria-label={name}
                  aria-valuetext={reading}
                />
              </dd>
            </div>
          );
        })}
      </dl>
      <p className="district-warning" data-warning={!!warning}>
        <UiIcon name={warning ? 'warning' : 'clock'} />
        {warning ? t('warning') + ' · ' + warning.name + ' ' + time(next) : t('clear')}
      </p>
      <PeakTiles run={district} baseline={baseline} />
      <GridGoals goals={goals} level="district" />
    </section>
  );
}
