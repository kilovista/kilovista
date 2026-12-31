// SPDX-FileCopyrightText: 2026 Kilovista contributors
// SPDX-License-Identifier: Apache-2.0

import type { CaseChoice, CaseReplay } from '../../api/client';
import type { Presentation } from './cases';
import { clock, connection } from '../../ui/format';
import { type Session } from './use-case';
import { interpolate } from '../display-clock';

export const yearEnd = 40;
const ring = 88;
const evening = 16; // 16:00, four hours after Warsaw noon.

function beforeCall(choice: CaseChoice) {
  return choice.series.batteryWh![choice.details.callStep! - 1]!;
}

// Winning years have no shortfall cause. A missed trip of the same distance
// in another choice still gives its full need, including the carried charge.
export function tripWh(data: CaseReplay, km: number) {
  for (const c of data.choices) {
    const cause = c.scores[0]!.cause;
    if (cause?.key === 'shortfall' && c.details.distanceKm === km) {
      return beforeCall(c) + Math.round(cause.amount * 1000);
    }
  }
}

type Night = Pick<Session, 'choice' | 'data' | 'cause' | 'phase' | 'positions' | 'elapsed'>;
function reserve(game: Night) {
  return Number(game.data.settings[1]!.values[game.positions[1]!]);
}

export function nightSample(game: Night, elapsed = game.elapsed) {
  const { choice, phase, cause, data } = game;
  const { night, callStep, distanceKm } = choice.details;
  const result = phase === 'result';
  const plan = phase === 'plan';
  const keep = reserve(game);
  const none = {
    keep,
    night: undefined,
    wh: undefined,
    need: undefined,
    kw: undefined,
    called: false,
    short: false,
    flow: 0,
    step: undefined,
  };
  if (result && cause?.key === 'overload') {
    return {
      ...none,
      night: cause.subject,
      step: cause.step,
      flow: 1,
      kw: data.goals[1]!.limit + cause.amount,
    };
  }
  if (result && (!cause || cause.key === 'savings')) {
    return none;
  }
  if (phase === 'play' && elapsed < yearEnd) {
    return { ...none, wh: keep * 1000, step: evening };
  }
  // Preview an evening with the fullest recorded starting battery.
  if (plan) {
    const wh = Math.max(...data.choices.map((c) => c.series.batteryWh![evening - 1]!));
    return { ...none, wh, step: evening, flow: wh > keep * 1000 ? -1 : 0 };
  }
  const time = interpolate(evening, callStep!, (elapsed - yearEnd) / (ring - yearEnd));
  const step = Math.floor(time);
  const called = step >= callStep!;
  const short = called && choice.year[night! - 1] === 'M';
  const { batteryWh, carW } = choice.series;
  const start = batteryWh![step - 1]!;
  return {
    keep,
    kw: undefined,
    night,
    step,
    called,
    short,
    wh: called ? start : interpolate(start, batteryWh![step]!, time - step),
    need: called ? tripWh(data, distanceKm!) : undefined,
    flow: called ? 0 : Math.sign(carW![step]!),
  };
}

export function nurse(game: Session): Presentation {
  const { data, scores, choice, t, fixed, cause, elapsed } = game;
  const { current, voltage } = connection(data.goals[1]!.limit * 1000);
  const count = scores[0]!.value;
  const p = fixed(scores[1]!.value, 1);
  const limit = game.money.whole(data.goals[2]!.limit);
  const s = game.money.whole(scores[2]!.value, data.goals[2]!.limit);
  const year = t('cases.nurse.year', { count: choice.year.length });
  const hardest = t('cases.nurse.hardest');
  const reasons = {
    shortfall: t('cases.nurse.shortfall', { count }),
    overload: t('cases.nurse.overload', { time: clock(cause?.step ?? 0, true) }),
    savings: scores[2]!.value === 0 ? t('cases.nurse.zero') : t('cases.nurse.savings'),
  };
  return {
    settings: [
      {
        index: 1,
        form: 'tiles',
        icon: 'battery',
        label: t('cases.nurse.keep'),
        labels: data.settings[1]!.values.map((n) => n + ' kWh'),
      },
      {
        index: 0,
        form: 'tiles',
        icon: 'clock',
        label: t('cases.nurse.charge'),
        labels: data.settings[0]!.values.map((n) => clock(((Number(n) + 12) % 24) * 4, true)),
      },
    ],
    goals: [
      {
        index: 0,
        name: t('cases.nurse.ready'),
        target: t('cases.nurse.maxMiss', { count: data.goals[0]!.limit }),
        value: scores[0]!.earned
          ? t('cases.nurse.missed', { count })
          : t('cases.nurse.failed', { count, limit: data.goals[0]!.limit }),
      },
      {
        index: 1,
        name: t('cases.nurse.connection'),
        voltage,
        target: t('cases.nurse.cap', { p: data.goals[1]!.limit }) + ' · ' + current,
        value: p + (scores[1]!.earned ? '' : ' / ' + data.goals[1]!.limit) + ' kW',
      },
      {
        index: 2,
        name: t('cases.nurse.saving'),
        target: t('cases.nurse.minimum', { s: limit }),
        value: t('cases.nurse.saved', {
          s: scores[2]!.earned ? s : s + ' / ' + limit,
        }),
      },
    ],
    run: t('cases.nurse.run'),
    why: cause ? reasons[cause.key as keyof typeof reasons] : t('cases.nurse.why', { count }),
    readings:
      game.phase === 'play' &&
      elapsed >= yearEnd &&
      choice.series.batteryWh![evening - 1]! < reserve(game) * 1000
        ? t('cases.nurse.carried')
        : null,
    timeline: { title: elapsed < yearEnd ? year : hardest, from: year, to: hardest },
  };
}
