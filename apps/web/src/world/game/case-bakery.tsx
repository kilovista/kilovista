// SPDX-FileCopyrightText: 2026 Kilovista contributors
// SPDX-License-Identifier: Apache-2.0

import { hint } from './case-hint';
import { interpolate } from '../display-clock';
import type { Presentation } from './cases';
import { clock } from '../../ui/format';
import { type Session } from './use-case';
import { UiIcon } from '../../ui/UiIcon';
import { Sample } from './CaseSample';

export function order(game: Session) {
  return Number(game.data.settings[1]!.values[game.positions[1]!]!);
}

function hourStep(hour: number) {
  return ((hour + 12) % 24) * 4;
}

function preview(game: Session) {
  return hourStep(Number(game.data.settings[0]!.values[game.positions[0]!]!));
}

export function bakerySample(game: Session, position: number) {
  const { phase, cause, choice, data } = game;
  const step = phase === 'plan' ? preview(game) : position;
  // Power starts here except in verdicts on completed windows. Stored Wh always end here.
  const at = phase === 'result' && cause?.key !== 'overload' ? step - 1 : step;
  function read(row: number[], time: number) {
    const i = Math.floor(time);
    const value = row[i] ?? 0;
    return interpolate(value, row[i + 1] ?? value, time - i);
  }
  const shop = read(data.facts.bakeryW!, at);
  const vans = read(choice.series.vansW!, at);
  return {
    step,
    shop,
    vans,
    total: shop + vans,
    oven: read(data.facts.ovenW!, at),
    energy: read(choice.series.vansWh!, step - 1),
  };
}

export function vanResult({ scores, t, fixed }: Session) {
  return scores[1]!.earned
    ? t('cases.bakery.full')
    : t('cases.bakery.short', { e: fixed(-scores[1]!.value, 1) });
}

export function bakery(game: Session): Presentation {
  const { t, scores, data, cause, number, choice, frame } = game;
  const hours = data.settings[0]!.values.map(Number);
  const o = order(game);
  const p = number((o + scores[0]!.value) * 1000);
  const b = game.money.whole(scores[2]!.value, data.goals[2]!.limit);
  const limit = game.money.whole(data.goals[2]!.limit);
  const reasons = {
    overload: t('cases.bakery.overload', { time: clock(cause?.step ?? 0, true) }),
    route: t('cases.bakery.route'),
    budget:
      cause?.key === 'budget' && hint(data, choice)?.setting === 0
        ? t('cases.bakery.early', { limit })
        : t('cases.bakery.budget', { value: o, limit }),
  };
  const power = choice.series.vansW!;
  return {
    settings: [
      {
        index: 0,
        form: 'hours',
        label: t('cases.bakery.start'),
        icon: 'clock',
        labels: hours.map((h) => clock(hourStep(h), true)),
        cheap: { from: hours.indexOf(22), label: t('cases.tariff.cheap') },
      },
      {
        index: 1,
        form: 'tiles',
        label: t('cases.bakery.order'),
        icon: 'grid',
        labels: data.settings[1]!.values.map((k) => k + ' kW'),
      },
    ],
    goals: [
      {
        index: 0,
        name: t('cases.bakery.bread'),
        target: t('cases.bakery.fit'),
        value: p + ' / ' + o + ' kW',
      },
      {
        index: 1,
        name: t('cases.bakery.vans'),
        target: t('cases.bakery.all'),
        value: vanResult(game),
      },
      {
        index: 2,
        name: t('cases.bakery.bill'),
        target: t('cases.bakery.under', { limit }),
        value: t('cases.bakery.cost', { b: scores[2]!.earned ? b : b + ' / ' + limit }),
      },
    ],
    why: cause ? reasons[cause.key as keyof typeof reasons] : t('cases.bakery.why'),
    run: t('cases.bakery.run'),
    readings: (
      <div className="case-load bakery-load">
        <b>
          <UiIcon name="van" />
          {t('cases.bakery.vans')}
        </b>
        <div>
          <strong data-watts>
            <Sample game={game} value={power[frame] ?? 0} next={power[frame + 1]} unit="kW" />
          </strong>
        </div>
      </div>
    ),
  };
}
