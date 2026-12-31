// SPDX-FileCopyrightText: 2026 Kilovista contributors
// SPDX-License-Identifier: Apache-2.0

import { gameEntry, backBy } from '../../navigation/game-history';
import { gameHome } from './use-session';
import { range } from '../../ui/format';
import { AppHeader } from '../../ui/AppHeader';
import { useEffect, useRef } from 'react';
import { useTranslation } from 'react-i18next';
import { UiIcon } from '../../ui/UiIcon';
import { PrimaryButton } from '../../ui/PrimaryButton';
import { Slider } from '../../ui/Slider';
import { useCampaignClock } from './campaign-reason';
import { useLiveNumbers } from '../../ui/LiveNumber';
import { loadingTone, type District } from '../world-preview';
import { eveningStep } from '../world-clock';
import type { RivalAnswer } from '../../api/client';
import type { Item } from '../world-campaign';
import { sites, groups, type Game } from './world-game';
import {
  chargeAt,
  BatteryMarker,
  Stock,
  project,
  Shop,
  Controls,
  SeasonIcon,
  useLabels,
} from './WorldGame';
import {
  place,
  target,
  guidance,
  zeroCount,
  candidate,
  equipment,
  funds,
  type Upgrade,
  type Trial,
} from './finale-state';
import type { Controller } from './use-finale';
import { FinaleDays } from './FinaleDays';
import { useForecast, forecastPeaks, goal, upgrades, type preview } from './finale-forecast';
import { badDays } from './year-copy';
import { GoalRow, Hint, Ways } from './Outcome';
import './Finale.css';
import { RivalPanel, Challenge } from './Rival';

type Props = { ctrl: Controller; game: Game };
const icons = { C: 'plug', B: 'battery', T: 'transformer', I: 'sun', W: 'home' } as const;
function itemName(code: Upgrade, { t, item }: ReturnType<typeof useLabels>) {
  if (code === 'WA' || code === 'WB') {
    return t('future.W');
  }
  return code === 'TS' ? t('future.TS') : item(code);
}
function News({ rules: r }: { rules: Trial['rules'] }) {
  const { t } = useLabels();
  return (
    <div className="future-news">
      {(
        [
          ['car', t('future.second', { n: r.secondCarPercent })],
          [
            'plug',
            t('future.fast', {
              hours: range((r.squareStartHour - 12) * 4, (r.squareEndHour - 12) * 4, true),
            }),
          ],
          ['home', t('future.homes', { n: r.homesPerEstate })],
          ['heat', t('future.heat')],
        ] as const
      ).map(([icon, label]) => (
        <span key={icon}>
          <UiIcon name={icon} />
          {label}
        </span>
      ))}
    </div>
  );
}
function Header({ end }: { end: () => void }) {
  const { t } = useLabels();
  return (
    <AppHeader
      onHome={() => gameHome(end)}
      place={t('riverside')}
      exit={{ icon: 'x', label: t('game.end'), onClick: end }}
    >
      <div className="kv-figures future-figures">
        <b>
          <UiIcon name="clock" />
          {t('future.when')}
        </b>
        <div>
          <span>● {t('future.safe')}</span>
          <span>
            <UiIcon name="grid" />
            {t('future.grid')}
          </span>
          <span>
            <UiIcon name="car" />
            {t('future.cars')}
          </span>
        </div>
      </div>
    </AppHeader>
  );
}
function seasonItem(k: Upgrade): k is Item {
  return k !== 'TS' && k !== 'WA' && k !== 'WB';
}
function mainAlarm(s: Trial) {
  return s.phase === 'result' && s.summary?.stars === 0 ? target(s.summary)?.site : undefined;
}
export function Tags({
  trial: s,
  alarm,
  changed,
  marker,
}: {
  trial: Trial;
  changed?: string[];
  marker?: (typeof sites)[number];
  alarm?: (typeof sites)[number];
}) {
  const { name, t } = useLabels();
  const { load } = useLiveNumbers();
  const day = s.phase === 'day' ? s.detail?.day : undefined;
  const target = day?.worstSite ?? alarm ?? marker;
  const hint = s.last?.site;
  const charge = day?.charge;
  const visible =
    s.phase === 'plan' ? sites : sites.filter((site) => site === target || changed?.includes(site));
  return visible.map((site) => {
    const i = sites.indexOf(site);
    const sample = day?.sites[site];
    return (
      <span
        className="district-tag"
        key={site}
        data-site={['A', 'B', 'C', 'station'][i]}
        data-change={changed?.indexOf(site)}
        data-hint={site === hint}
        data-worst={alarm === site}
        data-tone={alarm ? 'overload' : loadingTone(Math.abs(sample?.[s.step] ?? 0))}
      >
        <span>{name(site)}</span>
        <small>{site === 'SUBSTATION' ? t('game.shortStation') : name(site)}</small>
        {site !== 'BLOCK' && <BatteryMarker charge={chargeAt(charge, site, s.step)} />}
        {sample && <strong>{load(sample[s.step]!, sample)}</strong>}
      </span>
    );
  });
}
function hintSite(s: Trial) {
  if (s.phase !== 'plan') {
    return;
  }
  const hint = guidance(s);
  return hint?.missing.length ? hint.site : undefined;
}
function rivalHighlights(ctrl: Controller) {
  const { trial: s } = ctrl;
  const rival = ctrl.rival.playing && s.phase === 'result';
  const answer = rival ? ctrl.rival.state?.answer : null;
  const changed =
    answer && !answer.playerWins
      ? [...new Set(answer.changes.flatMap((c) => place(c.item) ?? []))]
      : undefined;
  const alarm = rival ? undefined : mainAlarm(s);
  return { answer, changed, alarm };
}
export function futureFrame(game: Game, base: District, ctrl: Controller) {
  const { trial: s } = ctrl;
  const day = s.phase === 'day' ? s.detail : undefined;
  const { answer, changed, alarm } = rivalHighlights(ctrl);
  const site = day?.day.worstSite;

  const season = day?.season ?? game.rules.seasons[s.phase === 'play' ? ctrl.season : 0]!.season;
  return {
    mood: {
      season,
      panels: game.rules.seasons.at(-1)!.panels,
      charge: day?.day.charge,
      equipment: equipment(s).filter(seasonItem),
      added: s.added.filter(seasonItem),
      extraHomes: s.rules.homesPerEstate,
      finaleResult: s.phase === 'result',
      hintSite: hintSite(s),
      changed,
      win: answer?.playerWins,
      dominant: answer?.dominant,
      summary: false,
      focus: site,
      alarm: site && day && Math.abs(day.day.sites[site][s.step]!) > 1 ? site : alarm,
    },
    step: day ? s.step : eveningStep,
    district: project(base, day?.day ?? game.plan.days[0]!),
    news: s.phase === 'plan' ? <News rules={s.rules} /> : null,
    tags: <Tags changed={changed} trial={s} alarm={alarm} />,
    futurePanel: <FinalePanel game={game} ctrl={ctrl} />,
    header: <Header end={ctrl.end} />,
  };
}

function PurchaseHint({ last, stars }: { last: ReturnType<typeof guidance>; stars: number }) {
  const { t } = useLabels();

  const label = t(
    stars === 1 ? 'future.forSecond' : stars === 2 ? 'future.forThird' : 'outcome.hint',
  );
  if (!last) {
    return <Hint label={label}>{t('future.dots')}</Hint>;
  }
  const { site, missing, refund } = last;
  if (!missing.length) {
    return null;
  }
  const items = [...new Set(missing.map((k) => t(k === 'TS' ? 'future.TS' : 'future.W')))].join(
    ', ',
  );
  const text =
    site === 'SUBSTATION' ? t('future.station', { items }) : t('future.estate', { site });
  return <Hint label={label}>{refund ? text + ' ' + t('future.returnFirst') : text}</Hint>;
}
function Delta({ change }: { change: ReturnType<typeof preview> | null }) {
  const { t, name } = useLabels();
  if (!change) {
    return <small className="future-delta">{change === null ? '' : t('future.unchanged')}</small>;
  }
  const { site, delta, value, from, to } = change;
  return (
    <small
      className="future-delta"
      data-direction={delta < 0 ? 'down' : value >= 1 ? 'danger' : 'up'}
    >
      {name(site)} {from} → {to}
    </small>
  );
}
function SettingHint({
  forecast,
  trial,
}: {
  forecast: ReturnType<typeof useForecast>;
  trial: Trial;
}) {
  const { t } = useLabels();
  const { better } = forecast;
  if (!better) {
    return null;
  }
  const label =
    better.choice === 'full'
      ? t('game.plan.night') + ' ' + (trial.full ? '50%' : '100%')
      : t(trial.spread ? 'SYNCHRONISED' : 'STAGGERED');
  return (
    <>
      {label} · <Delta change={better.change} />
    </>
  );
}
function forecastTone(value = 0) {
  return value >= 1 ? 'overload' : loadingTone(value);
}
function PlanProgress({ forecast }: { forecast: ReturnType<typeof useForecast> }) {
  const { t } = useLabels();
  return (
    <b>
      {!forecast.current.length ? (
        '…'
      ) : forecast.count === 4 ? (
        <>
          <UiIcon name="check" />
          <span className="world-sr-only">{t('future.progress', { n: 4 })}</span>
        </>
      ) : (
        t('future.progress', { n: forecast.count })
      )}
    </b>
  );
}
function Plan({ ctrl, game }: Props) {
  const { trial: s, change } = ctrl;
  const labels = useLabels();
  const { t, name } = labels;
  const forecast = useForecast(ctrl);
  const hint = guidance(s);
  const owned = equipment(s).filter(seasonItem);
  const fee = s.spread ? s.rules.spreadFee : 0;
  const model = {
    ...game,
    cash: funds(s) + fee,
    previous: owned,
    rules: { ...game.rules, spreadFee: s.rules.spreadFee },
    selection: { ...game.selection, owned, fee, full: s.full, spread: s.spread },
  };
  function cards(site: keyof typeof groups) {
    return upgrades(site).map((code) => {
      const locked = s.owned.some((k) => k === code);
      const added = s.added.includes(code);
      const missing = -funds(candidate(s, code));
      const kind = code[0] as keyof typeof icons;
      return (
        <button
          key={code}
          type="button"
          data-advice={s.marks?.includes(code)}
          disabled={locked || missing > 0}
          aria-pressed={added || locked}
          onClick={() => change(code)}
        >
          <span>
            <UiIcon name={code === 'TS' ? 'grid' : icons[kind]} />
            <Stock owned={locked} added={added} price={s.prices[code]} />
          </span>
          <strong>{itemName(code, labels)}</strong>
          <small>{t(code === 'TS' ? 'game.effectTS' : `game.effect${kind}`)}</small>
          {!locked && <Delta change={forecast.change(code)} />}
          {missing > 0 && <em>{t('game.missing', { n: missing })}</em>}
        </button>
      );
    });
  }
  return (
    <>
      <h2
        tabIndex={-1}
        className="future-goal"
        aria-describedby={hint?.missing.length ? 'outcome-hint' : undefined}
      >
        {t('future.goal')}
        <PlanProgress forecast={forecast} />
      </h2>
      {s.last && <PurchaseHint last={hint} stars={s.last.stars} />}
      <section className="game-peaks" aria-label={t('future.peaks')} aria-live="polite">
        {sites.map((site) => {
          const peak = forecast.current.find((p) => p.site === site);
          const marked = s.last?.marked && s.last.site === site;
          return (
            <div key={site} data-main={marked} data-tone={forecastTone(peak?.value)}>
              {marked && (
                <span className="future-flag" title={t('future.main')}>
                  <UiIcon name="warning" />
                  <span className="world-sr-only">{t('future.main')}</span>
                </span>
              )}
              {name(site)}
              <strong>
                {peak && (
                  <span title={t(`game.seasons.${peak.season}`)}>
                    <SeasonIcon season={peak.season} />
                  </span>
                )}
                {peak?.text ?? '…'}
              </strong>
            </div>
          );
        })}
      </section>
      <div className="game-row future-funds">
        <b>
          <UiIcon name="coins" />
          {t('game.funds.cash', { n: funds(s) })}
        </b>
        {s.saved ? (
          <button
            type="button"
            className="tutorial-link"
            aria-disabled={!s.added.length}
            onClick={ctrl.refund}
          >
            {t('future.refund')}
          </button>
        ) : (
          t('future.grant', { n: s.rules.grant })
        )}
      </div>
      <Shop
        key={s.advice ? 'advised' : 'plan'}
        marked={s.marks?.map(place)}
        initialTab={s.tab}
        onTab={ctrl.selectTab}
        game={model}
        send={() => {}}
        cards={cards}
      />
      <Controls
        marks={s.marks}
        preview={(choice) => <Delta change={forecast.change(choice)} />}
        hint={forecast.better && <SettingHint trial={s} forecast={forecast} />}
        game={model}
        send={(action) => {
          if (action === 'full' || action === 'spread') {
            change(action);
          }
        }}
      />
    </>
  );
}
function Day({ ctrl }: Props) {
  const { trial: s } = ctrl;
  const { t, name } = useLabels();
  const { load } = useLiveNumbers();
  const { time, explain } = useCampaignClock();
  if (!s.detail) {
    return <h2 tabIndex={-1}>{t(s.error ? 'game.retry' : 'updating')}</h2>;
  }
  const { day, season, reason } = s.detail;
  const min = Math.max(0, day.worstStep - 8),
    max = Math.min(day.sites.A.length - 1, day.worstStep + 8);
  const series = day.sites[day.worstSite];
  const count = day.carsTotal - day.carsReady;
  return (
    <>
      <h2 tabIndex={-1}>
        <SeasonIcon season={season} />
        {t(`game.seasons.${season}`)} · {t('game.clock.day', { n: s.number })}
      </h2>
      <b className="game-row">
        {name(day.worstSite)} {load(series[s.step]!, series)}
        {count > 0 && <em>{t('future.miss', { count })}</em>}
      </b>
      {reason && <span className="day-reason">{explain(reason)}</span>}
      <Slider
        ticks={8}
        min={min}
        max={max}
        value={s.step}
        aria-label={t('game.moment')}
        aria-valuetext={time(s.step)}
        onChange={(event) => ctrl.scrub(event.currentTarget.valueAsNumber)}
      />
      <div className="game-row">
        {time(min)}
        <b>{time(s.step)}</b>
        {time(max)}
      </div>
    </>
  );
}
function Contributions({ trial }: { trial: Trial }) {
  const labels = useLabels();
  const { t } = labels;
  if (!trial.added.length) {
    return null;
  }

  const count = zeroCount(trial.effects);
  const rows = trial.effects ?? trial.added.map((code) => ({ code, delta: undefined }));
  return (
    <details
      className="future-effects"

      onToggle={({ currentTarget }) => {
        if (currentTarget.open) {
          currentTarget.scrollIntoView({ block: 'nearest' });
        }
      }}
    >
      <summary>
        {t('future.effects')}
        {count > 0 && <span> · {t('future.zeroCount', { n: count })}</span>}
      </summary>
      <div aria-busy={!trial.effects}>
        {rows.map(({ code, delta }) => (
          <div key={code} data-zero={delta === 0}>
            <span>
              {itemName(code, labels)}
              {code[1] === 'S' ? '' : ' ' + code[1]}
            </span>
            <b>
              {delta === undefined ? (trial.effects ? '' : '…') : (delta >= 0 ? '+' : '') + delta}
              {delta === 0 && ' · ' + t('future.zero')}
            </b>
          </div>
        ))}
      </div>
    </details>
  );
}
function Result({ ctrl }: { ctrl: Controller }) {
  const { t, name } = useLabels();
  const { i18n } = useTranslation('world');
  const summary = ctrl.trial.summary!;
  if (summary.stars === 3) {
    return null;
  }
  const main = target(summary);
  const total = 1000 - summary.safe;
  const cars = summary.causes.some((c) => c.code === 'Q' && c.count * 2 > total);
  return (
    <GoalRow
      state={summary.stars ? 'plain' : 'no'}
      name={main ? name(main.site) : t('future.bad')}
      value={main ? badDays(t, main.count, total, i18n.language) : String(total)}
      why={main ? t(`future.${main.kind}`) : t(cars ? 'future.departure' : 'future.mixed')}
    />
  );
}
function TrialBody(props: Props) {
  const { ctrl } = props;
  const { trial: s } = ctrl;
  if (s.phase === 'plan') {
    return <Plan {...props} />;
  }
  if (s.phase === 'day') {
    return <Day {...props} />;
  }
  return (
    <>
      <FinaleDays ctrl={ctrl} />
      {s.phase === 'result' && (
        <>
          <Result ctrl={ctrl} />
          <div className="future-record">
            <SaveStatus trial={s} />
            {s.best !== undefined && <RecordScore best={s.best} />}
          </div>
          <Contributions trial={s} />
          {s.summary!.stars < 3 && <PurchaseHint last={guidance(s)} stars={s.summary!.stars} />}
        </>
      )}
    </>
  );
}
function pending(s: Trial) {
  return !s.error && (!s.summary || (s.phase === 'day' && !s.detail));
}
function usePanelFocus(
  phase: Trial['phase'],
  number: number | undefined,
  rival: boolean,
  answer: RivalAnswer | null | undefined,
) {
  const ref = useRef<HTMLElement>(null);
  useEffect(() => {
    const target = phase === 'result' && number ? '.future-picker' : 'h2';
    ref.current!.querySelector('.game-body')!.scrollTop = 0;
    ref.current!.querySelector<HTMLElement>(target)?.focus({ preventScroll: true });
  }, [phase, number, rival, answer]);
  return ref;
}
function FinalePanel(props: Props) {
  const { ctrl } = props;
  const { trial: s } = ctrl;
  const { phase } = s;
  const result = phase === 'result';
  const rival = result && ctrl.rival.playing;
  const answer = ctrl.rival.state?.answer;
  const ref = usePanelFocus(phase, s.number, rival, answer);
  return (
    <section
      ref={ref}
      className="game-panel future"
      data-rival={rival}
      data-phase={phase}
      aria-busy={pending(s)}
    >
      {rival ? (
        <RivalPanel ctrl={ctrl} />
      ) : (
        <>
          <div className={result ? 'game-body outcome' : 'game-body'} key={result ? 'play' : phase}>
            <TrialBody {...props} />
          </div>
          <Actions {...props} />
        </>
      )}
    </section>
  );
}
function Warning({ trial }: { trial: Trial }) {
  const { t, name } = useLabels();
  const { whole } = useLiveNumbers();
  const { highest } = goal(forecastPeaks(trial.summary?.forecast, whole));
  return (
    <div className="game-turn" aria-live="polite">
      {trial.advice && trial.advice.length > 1 ? (
        t('rival.progress', {
          n: Math.max(0, trial.advice.length - trial.marks!.length),
          total: trial.advice.length,
        })
      ) : highest && highest.value >= 1 ? (
        <em>{t('future.unlikely', { site: name(highest.site), value: highest.text })}</em>
      ) : (
        t('future.plan')
      )}
    </div>
  );
}
function Actions({ ctrl, game }: Props) {
  const { trial: s } = ctrl;
  const { phase, error } = s;
  const { t } = useLabels();
  const back = () => history.back();
  if (error) {
    return (
      <PrimaryButton icon="refresh" onClick={ctrl.retry}>
        {t(`game.${error}`)}
      </PrimaryButton>
    );
  }
  switch (phase) {
    case 'plan':
      return (
        <>
          <Warning trial={s} />
          <PrimaryButton icon="play" disabled={!s.summary} onClick={ctrl.run}>
            {t('future.run')}
          </PrimaryButton>
        </>
      );
    case 'play':
      return (
        <PrimaryButton icon="skip" onClick={ctrl.complete}>
          {t('game.skip')}
        </PrimaryButton>
      );
    case 'day':
      return (
        <PrimaryButton icon="back" onClick={back}>
          {t('future.back')}
        </PrimaryButton>
      );
    case 'result':
      return <ResultActions ctrl={ctrl} game={game} />;
  }
}
function ResultActions({ ctrl, game }: Props) {
  const { t } = useLabels();
  const perfect = ctrl.trial.summary!.stars === 3;
  // Forward can revisit an answered challenge after the active race has closed.
  const back = () => backBy(gameEntry().stage === 'rival' ? 2 : 1);
  const replay = t('outcome.replay'),
    change = t('future.change');
  return (
    <div className="outcome">
      <Ways
        primary={{
          icon: perfect ? 'refresh' : 'sliders',
          children: perfect ? replay : change,
          onClick: perfect ? ctrl.year : back,
        }}
      >
        <button type="button" onClick={perfect ? back : ctrl.year}>
          {perfect ? change : replay}
        </button>
        <Challenge ctrl={ctrl} game={game} />
      </Ways>
    </div>
  );
}
function RecordScore({ best }: { best: number }) {
  const { t } = useLabels();
  return (
    <b>
      {t('future.best')} · {best}
    </b>
  );
}
function SaveStatus({ trial }: { trial: Trial }) {
  const { t } = useLabels();
  return trial.stored !== undefined ? (
    <output className={trial.stored ? 'future-stored' : undefined}>
      {t(trial.stored ? 'years.saved' : 'years.failed')}
    </output>
  ) : null;
}
