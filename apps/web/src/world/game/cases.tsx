// SPDX-FileCopyrightText: 2026 Kilovista contributors
// SPDX-License-Identifier: Apache-2.0

import { caseId } from './case-id';
import { lazy, type ReactNode } from 'react';
import { UiIcon, type UiIconName } from '../../ui/UiIcon';
import { useLiveNumbers } from '../../ui/LiveNumber';
import { useDisplay, interpolate } from '../display-clock';
import { getPreferences } from '../../i18n/preferences';
import { clock } from '../../ui/format';
import { type Session } from './use-case';
import { Sample } from './CaseSample';
import { nurse } from './case-nurse';
import { bakery } from './case-bakery';
import { roofPlan } from './case-roof';
import { severalShort } from './case-hint';
import { carReadings } from './case-cars';

export type Setting = {
  index: number;
  label: string;
  icon: UiIconName;
  labels: string[];
  form: 'rows' | 'tiles' | 'hours';
  icons?: UiIconName[];
  help?: { title: string; items: string[] };
  cheap?: { from: number; label: string };
};
export type Presentation = {
  settings: [Setting, Setting];
  goals: { name: string; voltage?: string; target: string; value: string; index: number }[];
  run: string;
  why: string;
  previous?: string;
  status?: string;
  timeline?: { title: string; from: string; to: string };
  readings: ReactNode;
};

function updateReading(node: Element | null, text: string) {
  if (node && node.textContent !== text) {
    node.textContent = text;
  }
}

function CarMeters({ game }: { game: Session }) {
  const { power, powerText } = useLiveNumbers();
  const { step, load, nextLoad, limit, cars, t } = carReadings(game);
  useDisplay((position) => {
    const fraction = position - step;
    const watts = interpolate(load, nextLoad ?? load, fraction);
    const text = powerText(watts, limit);
    for (const el of document.querySelectorAll('.case-load .live-number,.case-box .live-number')) {
      updateReading(el, text);
    }
    const meter = document.querySelector<HTMLElement>('.load-bar div');
    if (meter) {
      meter.style.width = Math.min(100, (watts * 100) / limit) + '%';
    }
    document.querySelectorAll<HTMLElement>('.bay-tag').forEach((el, i) => {
      const { energy, next, needWh, present } = cars[i]!;
      const percent = (100 * interpolate(energy, next, fraction)) / needWh;
      el.querySelector<HTMLElement>(':scope > div > div')!.style.width = percent + '%';
      updateReading(el.querySelector('.live-number'), present ? Math.floor(percent) + '%' : '—');
    });
  });
  return (
    <>
      <div className="case-load" data-over={load > limit}>
        <b>
          <UiIcon name="load" />
          {t('cases.status.load')}
        </b>
        <div>
          <strong>{power(load, 'case', limit)}</strong>
          {t('cases.building.limit')}
        </div>
        <div className="load-bar">
          <div style={{ width: Math.min(100, (load * 100) / limit) + '%' }} />
        </div>
      </div>
      {(['charging', 'waiting'] as const).map((key) => (
        <div className="case-status" key={key}>
          <UiIcon name={key === 'charging' ? 'bolt' : 'clock'} />
          {t(`cases.status.${key}`)}
          <div>
            {cars.map((car) => (
              <b key={car.id} aria-hidden={!car[key]}>
                {car.id}
              </b>
            ))}
          </div>
        </div>
      ))}
    </>
  );
}
function cars(game: Session): Presentation {
  const { t, scores, data, number, money, cause, step } = game;
  const rules = data.settings[0]!.values as ('FULL' | 'EQUAL' | 'EARLIEST' | 'LEAST_SLACK')[];
  const limit = money.rate(data.goals[2]!.limit);
  const price = money.rate(scores[2]!.value, data.goals[2]!.limit);
  type Reason = 'priority' | 'shared' | 'late' | 'expensive' | 'overload';
  return {
    settings: [
      {
        index: 0,
        form: 'rows',
        label: t('cases.who'),
        icon: 'plug',
        labels: rules.map((key) => t(`cases.${key}`)),
        icons: ['bolt', 'equal', 'clock', 'timer'],
        help: { title: t('cases.help'), items: rules.map((key) => t(`cases.help${key}`)) },
      },
      {
        index: 1,
        form: 'hours',
        label: t('cases.start'),
        icon: 'clock',
        labels: data.settings[1]!.values.map((n) => clock(Number(n), true)),
        cheap: { from: 4, label: t('cases.tariff.cheap') },
      },
    ],
    goals: [
      {
        name: t('cases.goals.connection'),
        index: 0,
        target: t('cases.targets.cap'),
        value: number(scores[0]!.value) + ' / ' + number(data.goals[0]!.limit) + ' kW',
      },
      {
        name: t('cases.goals.cars'),
        index: 1,
        target: t('cases.targets.goal'),
        value: t('cases.values.ready', { n: scores[1]!.value }),
      },
      {
        name: t('cases.goals.bill'),
        index: 2,
        target: t('cases.targets.fair', { price: limit }),
        value: scores[2]!.earned
          ? t('cases.values.highest', { price: price + '/kWh' })
          : price + ' / ' + limit + '/kWh',
      },
    ],
    why: !cause
      ? t('cases.why')
      : severalShort(game.choice, data.goals[1]!.limit)
        ? t('cases.several')
        : t(`cases.${cause.key as Reason}`, {
            car: cause.subject,
            n: number(Math.round(cause.amount)),
            time: clock(cause.step, true),
          }),
    run: t('cases.run'),
    status: t(step >= 40 ? 'cases.tariff.cheapNow' : 'cases.tariff.day'),
    readings: <CarMeters game={game} />,
  };
}

function frost(game: Session): Presentation {
  const { data, t, scores, cause, fixed, frame, choice } = game;
  const load = choice.series.loadW!;
  const { comfort, temperature, difference } = game.units;
  const low = temperature(scores[0]!.value, data.goals[0]!.limit),
    high = temperature(scores[2]!.value, data.goals[2]!.limit);
  const peak = fixed(scores[1]!.value / 1000, 2);
  const time = clock(cause?.step ?? 0, true);
  const reasons = {
    cold: t('cases.frost.cold', { time }),
    hot: t('cases.frost.hot', { time }),
    overload: t('cases.frost.overload', { time }),
  };
  const pump = {
    FULL: t('cases.frost.limits.full'),
    LIGHT: '600 W',
    HALF: '400 W',
    DEEP: '250 W',
    OFF: t('cases.frost.limits.off'),
  };
  return {
    settings: [
      {
        index: 0,
        form: 'tiles',
        label: t('cases.frost.degrees'),
        icon: 'heat',
        labels: data.settings[0]!.values.map((n) => '+' + difference(Number(n))),
      },
      {
        index: 1,
        form: 'tiles',
        label: t(getPreferences().clock === '12' ? 'cases.frost.pumpRange' : 'cases.frost.pump'),
        icon: 'plug',
        labels: data.settings[1]!.values.map((key) => pump[key as keyof typeof pump]),
      },
    ],
    goals: [
      {
        name: t('cases.frost.goals.warm'),
        index: 0,
        target: t('cases.frost.comfort.lowGoal', { limit: comfort(data.goals[0]!.limit) }),
        value: !scores[0]!.earned
          ? low + ' / ' + comfort(data.goals[0]!.limit)
          : t('cases.frost.values.low', { t: low }),
      },
      {
        name: t('cases.frost.goals.comfortable'),
        index: 2,
        target: t('cases.frost.comfort.highGoal', { limit: comfort(data.goals[2]!.limit) }),
        value: !scores[2]!.earned
          ? high + ' / ' + comfort(data.goals[2]!.limit)
          : t('cases.frost.values.high', { t: high }),
      },
      {
        name: t('cases.frost.goals.street'),
        index: 1,
        target: t('cases.frost.streetGoal'),
        value: !scores[1]!.earned
          ? peak + ' / ' + fixed(data.goals[1]!.limit / 1000, 2) + ' kW'
          : t('cases.frost.streetPeak', { p: peak }),
      },
    ],
    why: cause ? reasons[cause.key as keyof typeof reasons] : t('cases.frost.why'),
    run: t('cases.frost.run'),
    readings: (
      <div className="case-load">
        <b>
          <UiIcon name="bolt" />
          {t('cases.frost.load')}
        </b>
        <div>
          <strong data-watts>
            <Sample game={game} value={load[frame]!} next={load[frame + 1]} unit="kW" />
          </strong>
          {t('cases.frost.streetGoal')}
        </div>
      </div>
    ),
  };
}

function roof(game: Session): Presentation {
  const { data, t, scores, cause, fixed, choice, frame } = game;
  const { labels, panels, options } = roofPlan(game);
  const made = choice.series.madeW!;
  const limit = data.goals[0]!.limit / 1000;
  const p = fixed(scores[0]!.value / 1000, 1);
  const e = fixed(scores[1]!.value, 0);
  const s = fixed(scores[2]!.value * 100, 0);
  const reasons = {
    export: t('cases.roof.export', { time: clock(cause?.step ?? 0, true) }),
    generation: t('cases.roof.generation', { limit: data.goals[1]!.limit }),
    evening: t('cases.roof.evening'),
  };
  return {
    settings: [
      {
        index: 0,
        form: 'rows',
        label: t('cases.roof.direction'),
        icon: 'solar',
        labels,
        icons: ['east', 'south', 'back', 'split'],
      },
      {
        index: 1,
        form: 'tiles',
        label: t('cases.roof.panels'),
        icon: 'sun',
        labels: panels.map(String),
      },
    ],
    goals: [
      {
        name: t('cases.roof.cable'),
        index: 0,
        target: t('cases.roof.cap', { limit }),
        value: p + ' / ' + limit + ' kW',
      },
      {
        name: t('cases.roof.energy'),
        index: 1,
        target: t('cases.roof.minimum', { limit: data.goals[1]!.limit }),
        value: e + (scores[1]!.earned ? '' : ' / ' + data.goals[1]!.limit) + ' kWh',
      },
      {
        name: t('cases.roof.dinner'),
        index: 2,
        target: t('cases.roof.share', { limit: data.goals[2]!.limit * 100 }),
        value: !scores[2]!.earned
          ? s + '% / ' + data.goals[2]!.limit * 100 + '%'
          : t('cases.roof.solar', { s }),
      },
    ],
    previous: t('cases.roof.previous', options),
    why: cause ? reasons[cause.key as keyof typeof reasons] : t('cases.roof.why'),
    run: t('cases.roof.run'),
    readings: (
      <div className="case-load">
        <b>
          <UiIcon name="sun" />
          {t('cases.roof.made')}
        </b>
        <div>
          <strong data-watts>
            <Sample
              game={game}
              value={made[frame % game.length]!}
              next={made[(frame + 1) % game.length]}
              unit="kW"
            />
          </strong>
        </div>
      </div>
    ),
  };
}

export const cases = [
  {
    id: caseId.cars,
    site: 'C',
    title: 'cases.title',
    place: 'block',
    icon: 'moon',
    pin: 'plug',
    defaults: [2, 4],
    season: 'AUTUMN',
    present: cars,
    Scene: lazy(() => import('./CaseScene')),
  },
  {
    id: caseId.frost,
    site: 'frost',
    title: 'cases.frost.title',
    place: 'riverside',
    icon: 'snow',
    pin: 'snow',
    defaults: [0, 0],
    season: 'WINTER',
    present: frost,
    Scene: lazy(() => import('./FrostScene')),
  },
  {
    id: caseId.roof,
    site: 'B',
    title: 'cases.roof.title',
    place: 'cases.roof.place',
    icon: 'sun',
    pin: 'solar',
    defaults: [1, 2],
    season: 'SUMMER',
    present: roof,
    Scene: lazy(() => import('./RoofScene')),
  },
  {
    id: caseId.bakery,
    site: 'bakery',
    title: 'cases.bakery.title',
    place: 'cases.bakery.place',
    icon: 'bread',
    pin: 'bread',
    defaults: [7, 3],
    season: 'AUTUMN',
    present: bakery,
    Scene: lazy(() => import('./BakeryScene')),
  },
  {
    id: caseId.nurse,
    site: 'nurse',
    title: 'cases.nurse.title',
    place: 'cases.nurse.place',
    icon: 'cross',
    pin: 'cross',
    defaults: [2, 0],
    season: 'AUTUMN',
    present: nurse,
    Scene: lazy(() => import('./NurseScene')),
  },
] as const;
export type ResidentCase = (typeof cases)[number];
export function findCase(id: string | null) {
  return cases.find((c) => c.id === id);
}
