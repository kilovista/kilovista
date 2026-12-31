// SPDX-FileCopyrightText: 2026 Kilovista contributors
// SPDX-License-Identifier: Apache-2.0

import { useEffect, useState } from 'react';
import type { FinaleSummary } from '../../api/client';
import { useLiveNumbers } from '../../ui/LiveNumber';
import { groups, sites, type Site } from './world-game';
import { candidate, keyOf, type Choice, type Trial, type Upgrade, type Tab } from './finale-state';
import type { Controller } from './use-finale';

type Forecast = FinaleSummary['forecast'];
export function forecastPeaks(forecast: Forecast = [], whole: (value: number) => string) {
  if (!forecast.length) {
    return [];
  }
  return sites.map((site) => {
    const peak = forecast.reduce((a, b) => (a.sites[site] >= b.sites[site] ? a : b));
    const value = peak.sites[site];
    return { site, value, season: peak.season, text: whole(value) };
  });
}
type Peaks = ReturnType<typeof forecastPeaks>;
export function goal(current: Peaks) {
  const highest = current.reduce<Peaks[number] | undefined>(
    (a, b) => (a && a.value >= b.value ? a : b),
    undefined,
  );
  return { count: current.filter((p) => p.value < 1).length, highest };
}
function differences(current: Peaks, next: Peaks) {
  return current.flatMap((p, i) => {
    const after = next[i];
    if (!after || p.text === after.text) {
      return [];
    }
    return [
      {
        site: p.site,
        from: p.text.replace(/\s*%$/, ''),
        to: after.text,
        value: after.value,
        delta: after.value - p.value,
      },
    ];
  });
}
export function preview(current: Peaks, next: Peaks) {
  const changes = differences(current, next);
  const { highest } = goal(current);
  const danger = changes
    .filter((c) => c.delta > 0 && c.value >= 1)
    .sort((a, b) => b.value - a.value);
  return (
    danger[0] ??
    changes.find((c) => c.site === highest?.site) ??
    changes.sort((a, b) => Math.abs(b.delta) - Math.abs(a.delta))[0]
  );
}
function reduction(current: Peaks, next: Peaks, site: Site) {
  return differences(current, next).find((c) => c.site === site && c.delta < 0);
}
export function upgrades(tab: Tab): Upgrade[] {
  return [...groups[tab], tab === 'SUBSTATION' ? 'TS' : tab === 'A' ? 'WA' : 'WB'];
}
type Answers = Partial<Record<Choice, Forecast>>;
function choices(s: Trial): Choice[] {
  const cards = upgrades(s.tab).filter((code) => !s.owned.some((item) => item === code));
  const settings: Choice[] = ['full'];
  if (keyOf(candidate(s, 'spread')) !== keyOf(s)) {
    settings.push('spread');
  }
  return [...settings, ...cards];
}
export function useForecast({ trial, previews }: Controller) {
  const { whole } = useLiveNumbers();
  const [batch, set] = useState<{ trial: Trial; answers: Answers }>();
  useEffect(() => {
    if (!trial.summary?.forecast.length) {
      return;
    }
    return previews(
      choices(trial).map((choice) => ({
        key: keyOf(candidate(trial, choice)),
        accept(forecast: Forecast) {
          set((old) => ({
            trial,
            answers: { ...(old?.trial === trial ? old.answers : {}), [choice]: forecast },
          }));
        },
      })),
    );
  }, [trial, previews]);
  const answers: Answers = batch?.trial === trial ? batch.answers : {};
  const current = forecastPeaks(trial.summary?.forecast, whole);
  const { count, highest } = goal(current);
  const next = (choice: Choice) => forecastPeaks(answers[choice], whole);
  const better =
    highest && highest.value >= 1
      ? (['full', 'spread'] as const)
          .flatMap((choice) => {
            const change = reduction(current, next(choice), highest.site);
            return change ? [{ choice, change }] : [];
          })
          .sort((a, b) => a.change.delta - b.change.delta)[0]
      : undefined;
  return {
    current,
    count,
    better,
    change: (choice: Choice) => (answers[choice] ? preview(current, next(choice)) : null),
  };
}
