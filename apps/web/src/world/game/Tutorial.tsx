// SPDX-FileCopyrightText: 2026 Kilovista contributors
// SPDX-License-Identifier: Apache-2.0

import { usePreferences } from '../../i18n/preferences';
import { useLiveNumbers } from '../../ui/LiveNumber';
import { interpolate, useDisplay, useMinutes } from '../display-clock';
import { PrimaryButton } from '../../ui/PrimaryButton';
import { Slider } from '../../ui/Slider';
import { useRef } from 'react';
import { useTranslation } from 'react-i18next';
import { UiIcon } from '../../ui/UiIcon';
import { clock as time, prices, range, supply } from '../../ui/format';
import { cause, won, type Night, type Lesson, type TutorialState } from './use-tutorial';
import { GoalRow, Hint, Verdict, Ways } from './Outcome';
import { usePlayback } from './use-playback';

type Send = TutorialState['nightAction'];
function useUnits() {
  usePreferences();
  const { t, i18n } = useTranslation('world');
  const locale = i18n.language;

  const number = (n: number) => n.toLocaleString(locale, { maximumFractionDigits: 2 });
  const kilo = (n: number) => number(n / 1000);
  const { cents: money, rate } = prices(locale);
  return { t, time, kilo, money, rate };
}

function priceBand(data: Night['data'], start: number) {
  return start >= data.nightStartStep && start < data.dayStartStep
    ? 'lesson.rate.cheap'
    : 'lesson.rate.expensive';
}

function Readings({ night }: { night: Night }) {
  const { last } = night;
  const { t, time } = useUnits();
  const rows = useReadingRows(night);

  return (
    <div className="night-readings" aria-live="polite">
      {last && <b>{t('lesson.result', { time: time(last.startStep, true) })}</b>}
      {rows.map(([key, icon, value, won]) => (
        <div key={key} className="game-row game-star">
          <UiIcon name={icon} />
          {t(`lesson.read.${key}`)}
          <span data-failed={won === false}>{value}</span>
        </div>
      ))}
    </div>
  );
}

const goalLabels = {
  peak: 'lesson.meter.connection',
  departure: 'lesson.meter.car',
  bill: 'lesson.read.bill',
} as const;

function useBill(night: Night) {
  const { data, index, last } = night;
  const { t, money } = useUnits();
  if (!last) {
    return t(priceBand(data, data.choices[index]!.startStep));
  }
  const bill = money(last.bill);
  if (last.billStar) {
    return bill;
  }
  if (!last.carStar) {
    return bill + ' · ' + t('outcome.incomplete');
  }
  const cheapest = Math.min(...data.choices.filter(won).map((c) => c.bill));
  const price = money(cheapest);

  const target = t('outcome.cheapest', { value: price }).replaceAll(' ', '\u00a0');
  return money(last.bill, cheapest) + '\u00a0· ' + target;
}

function useReadingRows(night: Night) {
  const { data, last } = night;
  const { kilo } = useUnits();
  const bill = useBill(night);
  const target = last?.carStar ? '' : ' / ' + kilo(data.arrivalWh + data.needWh);
  const rows = [
    ['bill', 'document', bill, last?.billStar],
    ['departure', 'car', last ? kilo(last.departureWh) + target + '\u00a0kWh' : '—', last?.carStar],
    [
      'peak',
      'home',
      (last ? kilo(last.peakW) : '—') + ' / ' + kilo(data.limitW) + '\u00a0kW',
      last?.limitStar,
    ],
  ] as const;
  return rows;
}

function Strip({ night, send }: { night: Night; send: Send }) {
  const { data, index } = night;
  const { t, time, kilo, rate } = useUnits();
  const {
    choices,
    arrivalStep: a,
    departureStep: b,
    nightStartStep: n,
    dayStartStep: d,
    heaterStartStep: h,
    heaterEndStep: e,
  } = data;
  const ratio = (step: number) => (100 * (step - a)) / (b - a);
  const selected = time(choices[index]!.startStep, true);
  return (
    <div className="night-strip">
      <label className="game-row" htmlFor="night-start">
        {t('lesson.strip.start')}
        <strong>{selected}</strong>
      </label>
      <div className="game-row night-rates">
        <span>
          {t('lesson.rate.expensive')}
          <br />
          {rate(data.dayPerKwh)}/kWh
        </span>
        <span>
          {t('lesson.rate.cheap')}
          <br />
          {rate(data.nightPerKwh)}/kWh
        </span>
      </div>
      <Slider
        cheap={[ratio(n), ratio(d)]}
        marker={[ratio(h), ratio(e)]}

        aria-label={t('lesson.strip.start')}
        id="night-start"
        min={0}
        max={choices.length - 1}
        value={index}
        extent={ratio(choices.at(-1)!.startStep)}
        aria-valuetext={selected}
        aria-describedby="night-hours"
        onChange={(event) => send({ index: event.currentTarget.valueAsNumber })}
      />
      <div id="night-hours">
        <div className="game-row">
          <time>{time(a, true)}</time>
          <time>{time(b, true)}</time>
        </div>
        <div className="night-window">
          {t('lesson.rate.cheap')} · {range(n, d)}
        </div>
        <div className="game-row">
          <UiIcon name="heat" />
          {t('lesson.strip.heater')} · {kilo(data.heaterW)} kW
          <b>{range(h, e)}</b>
        </div>
      </div>
    </div>
  );
}

function useHousePower(night: Night) {
  const { data, index, step } = night;
  const { power } = useLiveNumbers();
  const watts = data.choices[index]!.houseW[step]!;
  return { overload: watts > data.limitW, label: power(watts, 'lesson', data.limitW) };
}

export function TutorialTag({
  night,
  anchor,
  hidden,
}: {
  night: Night;
  anchor?: React.RefObject<HTMLDivElement | null>;
  hidden?: boolean;
}) {
  const { t } = useTranslation('world');
  const { overload, label } = useHousePower(night);
  const playing = night.phase === 'play';
  const warning = playing && overload;
  return (
    <div
      ref={anchor}
      className="district-tag world-house-tag"
      hidden={hidden}
      aria-hidden="true"
      data-tone={warning ? 'overload' : 'normal'}
    >
      {warning && <UiIcon name="warning" />}
      <bdi>{t('lesson.hud.house')}</bdi>
      {playing && <strong>{label}</strong>}
    </div>
  );
}

function Playback({ night }: { night: Night }) {
  const { data, index, step } = night;
  const { t, kilo, time } = useUnits();
  const { overload, label } = useHousePower(night);
  const live = useLiveNumbers();
  const choice = data.choices[index]!;
  const { arrivalStep: a, departureStep: b, limitW } = data;
  const energy = step === a ? data.arrivalWh : choice.carEnergyWh[step - 1]!;
  const target = data.arrivalWh + data.needWh;
  useMinutes(step);
  const timeBar = useRef<HTMLProgressElement>(null);
  const battery = useRef<HTMLProgressElement>(null);
  useDisplay((position) => {
    if (!timeBar.current || !battery.current) {
      return;
    }
    timeBar.current.value = position - a;
    battery.current.value = interpolate(
      energy,
      choice.carEnergyWh[step] ?? energy,
      position - step,
    );
  });
  const points = choice.houseW
    .slice(a, step + 1)
    .map((w, i) => `${(300 * i) / (b - a)},${120 - (100 * w) / limitW}`)
    .join(' ');
  return (
    <>
      <div className="game-row">
        <UiIcon name="home" />
        {t('lesson.meter.power')}
        <strong data-overload={overload}>{label}</strong>
      </div>
      <progress ref={timeBar} aria-label={t('cases.homeSubtitle')} value={step - a} max={b - a} />
      <div className="night-plot">
        <b>
          {t('lesson.meter.limit')} · {kilo(limitW)} kW · {supply(limitW)}
        </b>
        <svg viewBox="0 0 300 120" aria-hidden="true">
          <path d="M0 20H300" stroke="var(--kv-focus)" strokeDasharray="5 3" />
          <defs>
            <linearGradient
              id="night-power"
              gradientUnits="userSpaceOnUse"
              x1="0"
              x2="0"
              y1="0"
              y2="20"
            >
              <stop offset="1" stopColor="var(--kv-error)" />
              <stop offset="1" stopColor="var(--kv-accent)" />
            </linearGradient>
          </defs>
          <polyline fill="none" stroke="url(#night-power)" strokeWidth="3" points={points} />
        </svg>
        <div className="game-row">
          {time(a, true)}
          <time>{time(b, true)}</time>
        </div>
      </div>
      <div className="game-row">
        <UiIcon name="car" />
        {t('lesson.meter.car')}
        <strong>
          {live.energy(energy)} / {kilo(target)} kWh
        </strong>
      </div>
      <progress ref={battery} aria-label={t('lesson.meter.car')} max={target} value={energy} />
    </>
  );
}

function Feedback({ night }: { night: Night }) {
  const { data, last } = night;
  const { time, t } = useUnits();
  if (!last || won(last)) {
    return null;
  }
  const why = cause(data, last);
  const later = why === 'over' || why === 'later';
  return (
    <Hint label={t('outcome.hint')}>
      {t(later ? 'outcome.later' : 'outcome.earlier', { value: time(last.startStep, true) })}
    </Hint>
  );
}

function Result({
  night,
  homes,
  send,
  autumn,
  leave,
  title,
}: Omit<PanelProps, 'retry' | 'lesson'> & { night: Night; title: ReturnType<typeof usePlayback> }) {
  const { data, last } = night;
  const { t } = useTranslation('world');
  const rows = useReadingRows(night).toReversed();
  const why = cause(data, last!);
  const passed = won(last!);
  const first = rows.find((row) => !row[3]);
  const again = () => send('again');
  return (
    <div className="outcome">
      <Verdict
        ref={title}
        won={passed}
        title={t(passed ? 'outcome.won' : 'outcome.lost')}
        stars={rows.filter((row) => row[3]).length}
        total={rows.length}
        line={t(passed ? 'lesson.held' : 'outcome.pass')}
      />
      <div>
        {rows.map((row) => {
          const [key, , value, ok] = row;
          return (
            <GoalRow
              key={key}
              name={t(goalLabels[key])}
              state={ok ? 'ok' : 'no'}
              value={value}
              why={first === row ? t(`lesson.${why}`) : undefined}
            />
          );
        })}
      </div>
      {passed ? (
        <div className="outcome-why">{t('lesson.bridge', { n: homes })}</div>
      ) : (
        <Feedback night={night} />
      )}
      <Ways
        primary={
          passed
            ? { icon: 'chevronRight', onClick: autumn, children: t('lesson.exit.autumn') }
            : { icon: 'sliders', onClick: again, children: t('outcome.hour') }
        }
      >
        <button type="button" onClick={passed ? again : autumn}>
          {t(passed ? 'outcome.again' : 'outcome.year')}
        </button>
        <button type="button" onClick={leave}>
          {t('cases.back')}
        </button>
      </Ways>
    </div>
  );
}

function Content({ night, send }: { night: Night; send: Send }) {
  if (night.phase === 'play') {
    return <Playback night={night} />;
  }
  return (
    <>
      <Feedback night={night} />
      <Strip night={night} send={send} />
      <Readings night={night} />
    </>
  );
}

function Heading({ night }: { night: Night }) {
  const { phase, data } = night;
  const { time, kilo, t } = useUnits();
  if (phase === 'play') {
    return (
      <>
        <UiIcon name="clock" />
        <time data-minute>{time(night.step)}</time>
      </>
    );
  }
  return t('lesson.task', {
    in: time(data.arrivalStep, true),
    out: time(data.departureStep, true),
    n: kilo(data.needWh),
  });
}

type PanelProps = {
  autumn: () => void;
  leave: () => void;
  lesson: Lesson;
  send: Send;
  retry: () => void;
  homes: number;
};
export function TutorialPanel({ leave, lesson, send, autumn, retry, homes }: PanelProps) {
  const { t } = useTranslation('world');
  const night = 'data' in lesson ? lesson : undefined;
  const phase = lesson.phase;
  const title = usePlayback(
    phase,
    send,
    night ? night.data.departureStep - night.data.arrivalStep : 0,
    night ? night.step - night.data.arrivalStep : 0,
    5000,
    undefined,
    'skip',
    night?.data.arrivalStep,
  );
  return (
    <section className="game-panel tutorial-panel" data-phase={phase}>
      {night?.phase === 'result' ? (
        <Result
          night={night}
          title={title}
          send={send}
          autumn={autumn}
          homes={homes}
          leave={leave}
        />
      ) : (
        <>
          <div className="game-body" key={phase}>
            <h2
              tabIndex={-1}
              ref={title}
              aria-describedby={
                night?.phase === 'plan' && night.last && !won(night.last)
                  ? 'outcome-hint'
                  : undefined
              }
            >
              {night ? <Heading night={night} /> : t('cases.homeSubtitle')}
            </h2>
            {night && <Content night={night} send={send} />}
          </div>
          <Actions lesson={lesson} send={send} retry={retry} />
        </>
      )}
    </section>
  );
}

function Actions({ lesson, send, retry }: Pick<PanelProps, 'lesson' | 'send' | 'retry'>) {
  const { t } = useTranslation('world');
  const { phase } = lesson;
  if (phase === 'play') {
    return (
      <PrimaryButton icon="skip" onClick={() => send('skip')}>
        {t('lesson.action.skipNight')}
      </PrimaryButton>
    );
  }
  const night = phase === 'plan';
  return (
    <PrimaryButton
      icon={night ? 'play' : 'refresh'}
      disabled={phase === 'loading'}
      onClick={night ? () => send('play') : retry}
    >
      {t(night ? 'lesson.action.play' : phase === 'loading' ? 'game.loading' : 'game.retry')}
    </PrimaryButton>
  );
}
