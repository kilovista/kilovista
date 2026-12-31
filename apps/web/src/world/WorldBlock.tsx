// SPDX-FileCopyrightText: 2026 Kilovista contributors
// SPDX-License-Identifier: Apache-2.0

import { useRef } from 'react';
import { useLiveNumbers } from '../ui/LiveNumber';
import { useDisplay, interpolate } from './display-clock';
import { useTranslation } from 'react-i18next';
import { UiIcon } from '../ui/UiIcon';
import { GridGoals, PeakTiles } from './WorldGridPanel';
import { loadingTone, peaks, type District } from './world-preview';

const limitW = 250_000;

export function blockReading(day: District, baseline: District, step: number) {
  const { heatPumpW, pvW, chargingW, connectionW } = day.block[step]!;
  const groups = day.floorGroupsW[step]!;
  const flats = groups.reduce((sum, w) => sum + w);
  const run = peaks(day.blockRatio);
  return {
    step,
    nextRatio: day.blockRatio[Math.min(step + 1, day.blockRatio.length - 1)]!,
    next: day.block[Math.min(step + 1, day.block.length - 1)]!,
    nextFlats: day.floorGroupsW[Math.min(step + 1, day.floorGroupsW.length - 1)]!.reduce(
      (sum, w) => sum + w,
    ),
    run,
    baseline: day === baseline ? run : peaks(baseline.blockRatio),
    ready: day.blockReady,
    within: Math.abs(connectionW) <= limitW,
    below: Math.max(run.eveningPeak.ratio, run.nightPeak.ratio) < 1,
    demand: flats + heatPumpW + chargingW,
    ratio: day.blockRatio[step]!,
    connectionW,
    groups,
    systems: [
      { key: 'rooftop', icon: 'sun', watts: pvW },
      { key: 'plant', icon: 'refresh', watts: heatPumpW },
      { key: 'charging', icon: 'car', watts: chargingW },
    ] as const,
    flats,
  };
}

type Reading = ReturnType<typeof blockReading>;
export type BlockProps = { reading: Reading; onFloor: () => void; hint: boolean };

const floorKeys = [
  'labelsBlock.selection.floors_01_04',
  'labelsBlock.selection.floors_05_08',
  'labelsBlock.selection.floors_09_12',
] as const;

export function useBlockLabels() {
  const { t } = useTranslation('world');
  const { power } = useLiveNumbers();
  return {
    t,
    labels: {
      rooftop: t('labelsBlock.selection.solar'),
      plant: t('labelsBlock.selection.heat_pump'),
      charging: t('charging'),
      apartments: t('apartments'),
      garage: t('garage'),
      blockGoal: t('blockGoal'),
      blockReady: t('blockReady'),
    },
    kw: power,
    floor: (i: number) => t(floorKeys[i]!),
  };
}

export function BlockSystems({ reading, onFloor, hint }: BlockProps) {
  const { t, labels, kw, floor } = useBlockLabels();
  return (
    <div className="block-systems">
      <div className="block-row">
        <UiIcon name="cube" />
        {t('block')}
        <strong>{kw(reading.demand)}</strong>
      </div>
      <h2>{t('labelsBlock.systems')}</h2>
      {reading.systems.map(({ key, icon, watts }) => (
        <div className="block-row" data-system={key} key={key}>
          <UiIcon name={icon} />
          <span>
            {labels[key]}
            {key === 'charging' && <small>{labels.garage}</small>}
          </span>
          <strong>{kw(watts)}</strong>
        </div>
      ))}
      <h2>{labels.apartments}</h2>
      {reading.groups.map((w, i) => (
        <button className="block-row" type="button" key={floor(i)} onClick={onFloor}>
          <UiIcon name="cube" />
          {floor(i)} <strong>{kw(w, 'block')}</strong>
        </button>
      ))}
      <output>{hint && t('flatHint')}</output>
    </div>
  );
}

export function BlockPanel({ reading }: { reading: Reading }) {
  const { t, labels, kw } = useBlockLabels();

  const parts = [...reading.systems, { key: 'apartments', watts: reading.flats } as const];
  const bar = useRef<HTMLDivElement>(null);
  const { next, nextFlats } = reading;
  const values = [next.pvW, next.heatPumpW, next.chargingW, nextFlats];
  useDisplay((position) => {
    const children = bar.current?.children;
    if (!children) {
      return;
    }
    parts.forEach(({ watts }, index) => {
      const part = children[index];
      const next = values[index];
      if (part instanceof HTMLElement && next !== undefined) {
        part.style.flexGrow = String(interpolate(watts, next, position - reading.step));
      }
    });
  });
  const goals = [
    { label: labels.blockGoal, met: reading.below },
    { label: labels.blockReady, met: reading.ready },
  ];
  return (
    <section
      className="world-panel world-grid district-grid block-panel"
      aria-labelledby="block-demand"
    >
      <h2 id="block-demand">
        <UiIcon name="load" />
        {t('labelsBlock.buildingDemand')}
      </h2>
      <strong className="block-demand" data-tone={loadingTone(reading.ratio)}>
        {kw(reading.demand)}
      </strong>
      <div ref={bar} className="block-bar" aria-hidden="true">
        {parts.map(({ key, watts }) => (
          <span key={key} data-system={key} style={{ flexGrow: watts }} />
        ))}
      </div>
      {parts.map(({ key, watts }) => (
        <div className="block-row" key={key} data-system={key}>
          <i />
          {labels[key]}
          <strong>{kw(watts)}</strong>
        </div>
      ))}
      <div className="block-limit" data-met={reading.within}>
        {t('labelsBlock.readings.limit')}
        <strong>
          {kw(reading.connectionW, 'signed', limitW)} / {limitW / 1000} kW
        </strong>
        <span>
          {reading.within ? '✓ ' : '× '}
          {t(reading.within ? 'labelsEstate.withinRating' : 'labelsEstate.overload')}
        </span>
      </div>
      <GridGoals goals={goals} level="block" />
      <PeakTiles run={reading.run} baseline={reading.baseline} />
    </section>
  );
}
