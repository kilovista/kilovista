// SPDX-FileCopyrightText: 2026 Kilovista contributors
// SPDX-License-Identifier: Apache-2.0

import type { CaseChoice, CaseReplay } from '../../api/client';
import type { Session } from './use-case';

export function carsAt(data: CaseReplay, choice: CaseChoice, frame: number, playing: boolean) {
  const step = data.startStep + frame;
  const { car, arrival, departure, needWh } = data.facts;
  return car!.map((id, i) => {
    const visit = { id, arrival: arrival![i]!, departure: departure![i]!, needWh: needWh![i]! };
    const power = choice.series[`car${id}W`]![frame] ?? 0;
    const row = choice.series[`car${id}Wh`]!;
    const energy = row[frame - 1] ?? 0;
    const deliveredWh = row.at(-1)!;
    const present = !playing || (step >= visit.arrival && step < visit.departure);
    return {
      ...visit,
      present,
      charging: power > 0,
      waiting: present && !power && energy < visit.needWh,
      percent: Math.floor((100 * energy) / visit.needWh),
      energy,
      next: row[frame] ?? energy,
      deliveredWh,
      ready: deliveredWh >= visit.needWh,
    };
  });
}

export function carReadings(game: Session) {
  const { data, choice, frame, phase } = game;
  const load = choice.series.loadW!;
  return {
    ...game,
    cars: carsAt(data, choice, frame, phase === 'play'),
    limit: data.goals[0]!.limit,
    load: load[frame] ?? Math.round(choice.scores[0]!.value),
    nextLoad: load[frame + 1],
  };
}
export type CarSession = ReturnType<typeof carReadings>;
