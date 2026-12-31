// SPDX-FileCopyrightText: 2026 Kilovista contributors
// SPDX-License-Identifier: Apache-2.0

import { gameHome } from './use-session';
import { AppHeader } from '../../ui/AppHeader';
import { useLiveNumbers } from '../../ui/LiveNumber';
import { forecastTone } from '../world-mood';
import { useDisplay } from '../display-clock';
import { PrimaryButton } from '../../ui/PrimaryButton';
import { Slider } from '../../ui/Slider';
import { Advice, SeasonOutcome, YearOutcome } from './CampaignOutcome';
import { planAdvice } from './season-advice';
export { seasonAdvice } from './season-advice';
import { useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { UiIcon } from '../../ui/UiIcon';
import { getPreferences } from '../../i18n/preferences';
import { clock, prices } from '../../ui/format';
import { type Item } from '../world-campaign';
import { peaks, loadingTone, type District } from '../world-preview';
import {
  balance,
  ready,
  elapsed,
  maximum,
  momentWindow,
  replay,
  sites,
  groups,
  option,
  score,
  type Game,
  type Site,
  type Action,
  type Day,
} from './world-game';
import { usePlayback } from './use-playback';
export { advance, begin, initial, ready } from './world-game';

function round(game: Game) {
  return game.rules.seasons.find((entry) => entry.season === game.season)!;
}

const anchors = { A: 'A', B: 'B', BLOCK: 'C', SUBSTATION: 'station' };
const instantAt = (game: Game, index: number) =>
  new Date(Date.parse(round(game).start) + index * game.rules.stepMinutes * 60000).toISOString();

type MapDay = Pick<Day, 'sites' | 'worstSite' | 'charge'> & { forecast?: boolean };
type HardDay = Game['plan']['hardDay'];
const forecasts = new WeakMap<HardDay, MapDay>();
function forecastDay(hard: HardDay): MapDay {
  const previous = forecasts.get(hard);
  if (previous) {
    return previous;
  }
  const { A, B, BLOCK, SUBSTATION } = hard.sites;
  const day = {
    charge: hard.charge,
    forecast: true,
    worstSite: hard.site,
    sites: { A: A.readings, B: B.readings, BLOCK: BLOCK.readings, SUBSTATION: SUBSTATION.readings },
  };
  forecasts.set(hard, day);
  return day;
}
const projections = new WeakMap<MapDay, { base: District; district: District }>();
export function project(base: District, day: MapDay) {
  const previous = projections.get(day);
  if (previous?.base === base) {
    return previous.district;
  }
  const { A, B, BLOCK, SUBSTATION } = day.sites;
  const district: District = {
    ...base,
    ...peaks(A.map((_, i) => Math.max(...sites.map((site) => Math.abs(day.sites[site][i]!))))),
    A: { ...base.A, transformerRatio: A.map(Math.abs) },
    B: { ...base.B, transformerRatio: B.map(Math.abs) },
    blockRatio: BLOCK.map(Math.abs),
    substationRatio: SUBSTATION.map(Math.abs),
    forecast: !!day.forecast,
    campaignFlow: [A, B, BLOCK],
  };

  projections.set(day, { base, district });
  return district;
}
function alarmSite(game: Game, day: MapDay, step: number) {
  if (game.phase === 'final' || game.plan.season !== game.season) {
    return undefined;
  }
  if (!day.forecast) {
    const sample = maximum(day, step);
    return sample.ratio > 1 ? sample.site : undefined;
  }
  // A smaller export can be red while a larger import is still amber.
  const value = (site: Site) => day.sites[site][step]!;
  return sites
    .filter((site) => forecastTone(value(site)) === 'overload')
    .sort((a, b) => Math.abs(value(b)) - Math.abs(value(a)))[0];
}
const noPurchases: readonly Item[] = [];
function mapEquipment({ phase, plan, season, selection }: Game) {
  if (phase !== 'plan' || plan.season !== season) {
    return selection.owned;
  }
  // Keep the previous forecast visible, but show a new battery immediately.
  const batteries = selection.owned.filter(
    (code) => kind(code) === 'B' && !plan.owned.includes(code),
  );
  return batteries.length ? [...plan.owned, ...batteries] : plan.owned;
}
export function frame(game: Game, base: District, clock: number, end: () => void) {
  const { phase, plan } = game;
  const playing = phase === 'play';
  const done = phase === 'result' || phase === 'final';
  const { index, step: tick } = replay(game);
  const draw = done ? score(game).worst : plan.days[index]!;
  const day = phase === 'plan' ? forecastDay(plan.hardDay) : draw;
  const owned = mapEquipment(game);
  const step =
    phase === 'plan' ? clock : playing ? tick : phase === 'final' ? draw.worstStep : game.frame;
  const district = project(base, day);
  const charge = phase !== 'final' && plan.season === game.season ? day.charge : undefined;
  return {
    mood: {
      season: game.season,
      equipment: owned,
      charge,
      panels: round(game).panels,
      added: phase === 'plan' ? owned.filter((item) => !game.previous.includes(item)) : noPurchases,
      summary: phase === 'final',
      alarm: alarmSite(game, day, step),
      focus: phase === 'result' ? day.worstSite : undefined,
    },
    news: phase === 'plan' ? <News game={game} /> : null,
    game,
    district,
    step,

    timeline: {
      locked: phase !== 'plan',
      instant: (i: number) => instantAt(game, i),
    },
    header: <Hud end={end} game={game} done={done} />,
    end,
    Panel,
    tags: (
      <Tags
        readings={charge}
        owned={owned}
        district={district}
        game={game}
        day={day}
        step={step}
        done={done}
      />
    ),
    stay: () => {},
  };
}

export function useLabels() {
  const { t, i18n } = useTranslation('world');
  const locale = i18n.language;
  const { percent } = useLiveNumbers();
  const money = prices(locale).whole;
  function name(site: Site) {
    if (site === 'BLOCK') {
      return t('block');
    }
    return site === 'SUBSTATION' ? t('station') : t('estateName', { estate: site });
  }
  const item = (code: Item) => t(`game.${kind(code)}`);
  const label = (site: Site) =>
    site === 'A' || site === 'B' ? t('transformerName', { estate: site }) : name(site);

  function weather(season: Game['season'], key: Game['rules']['draws'][number]) {
    if (key === 'cold-or-cloudy') {
      if (season === 'WINTER') {
        return t('game.weather.cold');
      }
      if (season === 'SUMMER') {
        return t('game.weather.hot');
      }
    }
    return key === 'ordinary' ? t('game.weather.ordinary') : t(`game.${key}`);
  }
  return {
    t,
    percent,
    money,
    name,
    item,
    label,
    time: clock,
    weather,
    draw: (game: Game, index: number) => weather(game.season, game.rules.draws[index - 1]!),
  };
}

const goals = ['grid', 'cars', 'reserve'] as const;
const icons = { C: 'plug', B: 'battery', T: 'transformer', I: 'sun' } as const;
const kind = (code: Item) => code[0] as keyof typeof icons;

export function SeasonIcon({ season }: { season: Game['season'] }) {
  const names = { AUTUMN: 'leaf', WINTER: 'snow', SPRING: 'spring', SUMMER: 'summer' } as const;
  return <UiIcon className={season} name={names[season]} />;
}
function Hud({ game, done, end }: { game: Game; done: boolean; end: () => void }) {
  const { t } = useLabels();
  const { season, rules } = game;
  const stars = done ? score(game).stars : [];
  const left = balance(game);
  return (
    <AppHeader
      onHome={() => gameHome(end)}
      place={t('riverside')}
      exit={{ icon: 'x', label: t('game.end'), onClick: end }}
    >
      <div className="kv-figures season-figures">
        <b>
          <SeasonIcon season={season} />
          {t(`game.seasons.${season}`)}
          <span>
            {t('game.clock.season', {
              n: rules.seasons.indexOf(round(game)) + 1,
              total: rules.seasons.length,
            })}
          </span>
        </b>
        <b aria-live="polite">
          <UiIcon name="coins" />
          {left === 1
            ? t('game.campaign.credit', { count: left })
            : t('game.funds.cash', { n: left })}
        </b>
        <div>
          {goals.map((goal, i) => (
            <span key={goal}>
              {done ? (
                <>
                  <UiIcon name={stars[i] ? 'check' : 'x'} className={stars[i] ? 'met' : 'unmet'} />
                  <span className="world-sr-only">
                    {t(stars[i] ? 'game.campaign.met' : 'game.campaign.unmet')}
                  </span>
                </>
              ) : (
                <UiIcon name="ring" className="pending" />
              )}
              <UiIcon
                className="goal-icon"
                name={goal === 'grid' ? 'grid' : goal === 'cars' ? 'car' : 'coins'}
              />
              <span className="goal-label">{t(`game.goals.${goal}`)}</span>
              {goal === 'reserve' && ` ≥ ${rules.reserve}`}
            </span>
          ))}
        </div>
      </div>
    </AppHeader>
  );
}
function News({ game }: { game: Game }) {
  const { t, percent } = useLabels();
  const { cars, pumps, panels } = round(game);
  const news = {
    AUTUMN: t('game.carsNews', { share: percent(cars) }),
    WINTER: t('game.heatNews', { share: percent(pumps) }),
    SPRING: t('game.panelsNews', { share: percent(panels) }),
    SUMMER: t('game.moreNews', {
      cars: percent(cars),
      pumps: percent(pumps),
      panels: percent(panels),
    }),
  };
  const icon = { AUTUMN: 'car', WINTER: 'heat', SPRING: 'sun', SUMMER: 'summer' } as const;
  return (
    <div className="game-news">
      <UiIcon name={icon[game.season]} />
      {news[game.season]}
    </div>
  );
}
function Reading({
  value,
  series,
  warning,
}: {
  warning?: boolean;
  value: number;
  series?: readonly number[];
}) {
  const { t } = useLabels();
  const live = useLiveNumbers();
  return (
    <strong>
      {warning && <UiIcon name="warning" />}
      {value < 0 && (
        <span className="live-export" title={t('game.export')}>
          ↶<span className="world-sr-only">{t('game.export')}</span>
        </span>
      )}
      {series ? live.load(value, series) : live.whole(value)}
    </strong>
  );
}
export function chargeAt(
  readings: Day['charge'] | undefined,
  site: keyof typeof groups,
  step: number,
) {
  return readings?.[site]?.[step];
}
export function BatteryMarker({ charge }: { charge?: number }) {
  const { t } = useTranslation('world');
  return charge === undefined ? null : (
    // The WebGL marker is drawn on the canvas. Its visual tag icons are hidden.
    // oxlint-disable-next-line jsx-a11y/prefer-tag-over-role
    <span className="world-sr-only" role="img" aria-label={t('game.reason.charged', { charge })} />
  );
}
function Markers({
  site,
  owned,
  charge,
}: {
  site: keyof typeof groups;
  owned: readonly Item[];
  charge?: number;
}) {
  const { item } = useLabels();
  return (
    <>
      <BatteryMarker charge={charge} />
      <span className="game-marker">
        {groups[site]
          .filter((code) => owned.includes(code))
          .map((code) => (
            <span
              key={code}
              title={item(code)}
              aria-hidden={kind(code) === 'B' && charge !== undefined}
            >
              <span className="world-sr-only">{item(code)}</span>
              <UiIcon name={icons[kind(code)]} />
            </span>
          ))}
      </span>
    </>
  );
}
function Tags({
  readings,
  owned,
  district,
  game,
  day,
  step,
  done,
}: {
  owned: readonly Item[];
  district: District;
  readings?: Day['charge'];
  game: Game;
  day: MapDay;
  step: number;
  done: boolean;
}) {
  const { name, t } = useLabels();
  return sites.map((site) => {
    const value = day.sites[site][step]!;
    const tone = day.forecast ? forecastTone(value) : loadingTone(Math.abs(value));
    return (
      <span
        key={site}
        className="district-tag"
        data-site={anchors[site]}
        data-tone={tone}
        data-worst={done && site === day.worstSite}
      >
        <span>{name(site)}</span>
        <small>{site === 'SUBSTATION' ? t('game.shortStation') : anchors[site]}</small>
        <Reading
          warning={tone === 'overload'}
          value={value}
          series={day.forecast ? day.sites[site] : game.plan.days.flatMap((d) => d.sites[site])}
        />
        {(site === 'A' || site === 'B') && (
          <span className="game-homes">{t('game.homes', { n: district[site].houses.length })}</span>
        )}
        {site !== 'BLOCK' && (
          <Markers owned={owned} site={site} charge={chargeAt(readings, site, step)} />
        )}
      </span>
    );
  });
}
type Props = { game: Game; send: (action: Action, reminder?: Game['reminder']) => void };
function Bill({ game, total = false }: { game: Game; total?: boolean }) {
  const { t, money } = useLabels();
  return (
    <div className="game-row game-bill">
      <UiIcon name="document" />
      {t(total ? 'game.totals.total' : 'game.totals.bill')}
      <b>{money(total ? game.history.reduce((sum, row) => sum + row.bill, 0) : game.plan.bill)}</b>
    </div>
  );
}
const tones = { SAFE: 'normal', EDGE: 'high', OVER: 'overload' } as const;
function forecastMessage({ hardDay, owned }: Game['plan']) {
  if (hardDay.risk === 'OVER') {
    return 'over';
  }
  if (hardDay.risk === 'EDGE') {
    return hardDay.late ? 'late' : 'edge';
  }
  const held = (['A', 'B'] as const).some(
    (site) =>
      owned.includes(site === 'A' ? 'IA' : 'IB') &&
      Math.abs(1 + Math.min(...hardDay.sites[site].readings)) <= 1e-9,
  );
  return held ? 'held' : 'safe';
}
function ForecastLine({ game }: { game: Game }) {
  const { t } = useLabels();
  const risk = game.plan.hardDay.risk;
  const current = ready(game) && !game.error;
  return (
    <div
      className="game-turn forecast-line"
      aria-live="polite"
      data-tone={current ? tones[risk] : undefined}
    >
      {current ? (
        <>
          <UiIcon name={risk === 'SAFE' ? 'check' : 'warning'} />
          {t(`game.forecast.${forecastMessage(game.plan)}`)}
        </>
      ) : game.error ? null : (
        t('updating')
      )}
    </div>
  );
}
function Forecast({ game }: { game: Game }) {
  const [reserve] = useState(() => !!planAdvice(game));
  const { name } = useLabels();
  return (
    <>
      <div className="game-peaks" data-reserve={reserve}>
        {sites.map((site) => {
          const { peak: value, risk } = game.plan.hardDay.sites[site];
          return (
            <div key={site} data-tone={tones[risk]}>
              {name(site)}
              <Reading value={value} />
            </div>
          );
        })}
      </div>
      <Bill game={game} />
    </>
  );
}
export function Stock({ owned, added, price }: { owned: boolean; added: boolean; price: number }) {
  const { t } = useLabels();
  return (
    <>
      {added && !owned && <u>{t('game.giveBack')}</u>}
      <b>
        <UiIcon name={owned ? 'lock' : added ? 'check' : 'coins'} />
        {owned ? t('game.stock.owned') : added ? t('game.stock.added') : price}
      </b>
    </>
  );
}
function Upgrade({ game, send, code }: Props & { code: Item }) {
  const { t, item } = useLabels();
  const owned = game.previous.includes(code);
  const added = game.selection.owned.includes(code);
  const { missing } = option(game, code);
  return (
    <button
      type="button"
      data-advice={planAdvice(game)?.change === code}
      disabled={owned || !!missing}
      aria-pressed={added}
      onClick={() => send(code)}
    >
      <span>
        <UiIcon name={icons[kind(code)]} />
        <Stock owned={owned} added={added} price={game.rules.prices[code]} />
      </span>
      <strong>{item(code)}</strong>
      <small>{t(`game.effect${kind(code)}`)}</small>
      {missing > 0 && <em>{t('game.missing', { n: missing })}</em>}
    </button>
  );
}
const tabs = Object.keys(groups) as (keyof typeof groups)[];
export function Shop(
  props: Props & {
    marked?: (keyof typeof groups | undefined)[];
    initialTab?: keyof typeof groups;
    onTab?: (tab: keyof typeof groups) => void;
    cards?: (site: keyof typeof groups) => React.ReactNode;
  },
) {
  const { t, name } = useLabels();
  const [chosen, setSite] = useState<keyof typeof groups>();
  const site = chosen ?? props.initialTab ?? 'A';
  function select(tab: keyof typeof groups) {
    setSite(tab);
    props.onTab?.(tab);
  }
  return (
    <section className="game-shop">
      <h3>
        <UiIcon name="wrench" />
        {t('game.plan.shop')}
      </h3>
      <div role="tablist" aria-label={t('game.plan.shop')}>
        {tabs.map((key, i) => (
          <button
            type="button"
            role="tab"
            data-mark={props.marked?.includes(key)}
            id={'tab-' + key}
            key={key}
            aria-selected={site === key}
            tabIndex={site === key ? 0 : -1}
            aria-controls="equipment"
            onClick={() => select(key)}
            onKeyDown={(event) => {
              if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') {
                return;
              }
              const next =
                tabs[(i + tabs.length + (event.key === 'ArrowRight' ? 1 : -1)) % tabs.length]!;
              select(next);
              document.getElementById('tab-' + next)?.focus();
            }}
          >
            {name(key)}
          </button>
        ))}
      </div>
      <div role="tabpanel" id="equipment" aria-labelledby={'tab-' + site}>
        {props.cards?.(site) ??
          groups[site].map((code) => (
            <Upgrade
              {...props}
              key={code}
              code={code}
              send={(action) => {
                setSite(site);
                props.send(action);
              }}
            />
          ))}
      </div>
    </section>
  );
}
export function Controls({
  game,
  send,
  preview,
  marks,
  hint,
}: Props & {
  marks?: string[];
  preview?: (action: 'full' | 'spread') => React.ReactNode;
  hint?: React.ReactNode;
}) {
  const { t, percent } = useLabels();
  const { rules, selection: plan } = game;
  const [expanded, setExpanded] = useState(
    () => window.innerWidth >= 900 || !!marks?.some((key) => key === 'full' || key === 'spread'),
  );
  const timers = !(plan.owned.includes('CA') && plan.owned.includes('CB'));
  const spread = option(game, 'spread');
  const fee = plan.spread ? plan.fee : spread.candidate!.fee;
  function segment(action: 'full' | 'spread', label: string, values: string[]) {
    return (
      <fieldset data-advice={marks?.includes(action)} aria-label={label} className="game-row">
        <UiIcon name={action === 'full' ? 'moon' : 'clock'} />
        <b>{label}</b>
        {values.map((text, i) => (
          <button
            type="button"
            key={text}
            aria-label={preview ? text : undefined}
            aria-describedby={preview && plan[action] !== !!i ? 'preview-' + action : undefined}
            aria-pressed={plan[action] === !!i}
            disabled={action === 'spread' && !!i && !!spread.missing}
            onClick={() => {
              if (plan[action] !== !!i) {
                send(action);
              }
            }}
          >
            {text}
            {plan[action] !== !!i && preview && (
              <span id={'preview-' + action}>{preview(action)}</span>
            )}
          </button>
        ))}
      </fieldset>
    );
  }
  return (
    <details
      className="game-controls"
      open={expanded}
      onToggle={(event) => setExpanded(event.currentTarget.open)}
    >
      <summary>
        {hint ?? (
          <>
            {t('levers')} · {percent(rules.nightShares[Number(plan.full)]!)}
            {timers && ' · ' + t(plan.spread ? 'STAGGERED' : 'SYNCHRONISED')}
          </>
        )}
      </summary>
      {segment('full', t('game.plan.night'), rules.nightShares.map(percent))}
      {timers &&
        segment('spread', t('timers'), [t('SYNCHRONISED'), t('game.funds.fee', { count: fee })])}
    </details>
  );
}
function Replay({ game }: { game: Game }) {
  const { t, time, label, percent } = useLabels();
  const { load } = useLiveNumbers();
  const { days, worst } = elapsed(game);
  const { index, step, steps } = replay(game);
  const progress = useRef<HTMLProgressElement>(null);
  const marker = useRef<HTMLElement>(null);
  useDisplay((position) => {
    const bar = progress.current;
    if (bar) {
      bar.value = (index - 1) * steps + position + 1;
    }
    const day = marker.current;
    if (day) {
      day.style.width = percentWidth((position + 1) / steps);
    }
  });
  const trace = game.plan.days[index]!.sites[worst.site].slice(0, step + 1).map(Math.abs);
  const start = Math.max(0, trace.length - 1 - Math.round(240 / game.rules.stepMinutes));
  const ceiling = Math.max(1.15, worst.ratio * 1.1);
  const y = (ratio: number) => 100 - (100 * ratio) / ceiling;
  const points = trace
    .slice(start)
    .map((value, i) => [(100 * i) / Math.max(1, step - start), y(value)].join(','));
  return (
    <>
      <h3>{t('game.load.checks')}</h3>
      <progress
        ref={progress}
        aria-label={t('game.load.checks')}
        value={game.frame + 1}
        max={steps * game.rules.draws.length}
      />
      <div className="game-days">
        {game.rules.draws.map((key, i) => {
          const sample = days[i];
          const status = !sample
            ? 'waiting'
            : sample.end < steps - 1
              ? 'live'
              : sample.ratio > 1
                ? 'overload'
                : 'passed';
          return (
            <b key={key} data-check={status}>
              <i
                ref={status === 'live' ? marker : undefined}
                aria-hidden="true"
                style={{ width: percentWidth(sample ? (sample.end + 1) / steps : 0) }}
              />
              {t('game.clock.day', { n: i + 1 })}
              <span>{status === 'live' ? t('game.load.live') : t(`game.gridCheck.${status}`)}</span>
            </b>
          );
        })}
      </div>
      <div className="game-worst" data-tone={loadingTone(worst.ratio)}>
        <div className="game-row">
          {t('game.load.worst')}
          <strong>{load(worst.ratio)}</strong>
        </div>
        <div className="game-row">
          <b>{label(worst.site)}</b>
          <time>
            {t('game.clock.day', { n: worst.index })} · {time(worst.step)}
          </time>
        </div>
        <div className="game-bar">
          <span style={{ width: percentWidth(worst.ratio / ceiling) }} />
          <b style={{ left: percentWidth(1 / ceiling) }}>{percent(1)}</b>
        </div>
      </div>
      <div className="game-chart">
        <h3>
          {t('game.load.live')} · {label(worst.site)}
        </h3>
        <b style={{ visibility: worst.exporting ? 'visible' : 'hidden' }}>{t('game.solarPeak')}</b>
        <svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
          <path d={`M0 ${y(1)}H100`} stroke="var(--kv-error)" strokeDasharray="1 1" />
          <polygon points={`0,100 ${points.join(' ')} 100,100`} fill="currentColor" opacity=".14" />
          <polyline
            points={points.join(' ')}
            stroke="currentColor"
            fill="none"
            vectorEffect="non-scaling-stroke"
            strokeWidth="3"
          />
        </svg>
        <div className="game-row">
          <time>{time(start)}</time>
          <time>{time(step)}</time>
        </div>
      </div>
    </>
  );
}
function percentWidth(value: number) {
  return `${100 * value}%`;
}

function exportsAtPeak(day: Day) {
  return day.sites[day.worstSite][day.worstStep]! < 0;
}

function Moment({ game, send }: Props) {
  const { t, time, draw } = useLabels();
  const { load } = useLiveNumbers();
  const { start, end, worst } = momentWindow(game);
  const index = game.plan.days.lastIndexOf(worst);
  const step = game.frame;
  const value = worst.sites[worst.worstSite][step]!;
  const edge = getPreferences().clock === '12' ? 0.4 : 0.25;
  const position = (step - start) / (end - start);
  const thumb = useRef<HTMLDivElement>(null);
  useDisplay((frame) => {
    thumb.current?.style.setProperty('--position', percentWidth((frame - start) / (end - start)));
  });
  return (
    <div className="game-moment" data-tone={loadingTone(Math.abs(value))}>
      <div className="game-row">
        <UiIcon name="clock" />
        <b>{t(exportsAtPeak(worst) ? 'game.solarPeak' : 'game.moment')}</b>
        <span>
          {t('game.clock.day', { n: index })} · {draw(game, index)}
        </span>
      </div>
      <div className="game-bar">
        <strong style={{ left: percentWidth(position) }}>
          {load(value, worst.sites[worst.worstSite])}
          <time>{time(step)}</time>
        </strong>
        <Slider
          thumbRef={thumb}
          min={start}
          max={end}
          value={step}
          aria-label={t('game.moment')}
          aria-valuetext={time(step)}
          onChange={(event) => send({ scrub: event.currentTarget.valueAsNumber })}
        />
      </div>
      <div className="game-row">
        <time>{position > edge && time(start)}</time>
        <time>{position < 1 - edge && time(end)}</time>
      </div>
      <button type="button" onClick={() => send('watch')}>
        <UiIcon name="play" />
        {t('game.watch')}
      </button>
    </div>
  );
}
function Notes({ game }: { game: Game }) {
  const { t, percent } = useLabels();
  return (
    <details>
      <summary>{t('game.campaign.notes')}</summary>
      <Bill game={game} />
      <p>{t('game.hint')}</p>
      <p>{t('game.fixed')}</p>
      <p>{t('game.reverse', { limit: percent(game.rules.reverseLimit) })}</p>
      <p>{t('game.currency')}</p>
    </details>
  );
}
function YearDetails({ game }: { game: Game }) {
  const { t, item, name, label, percent } = useLabels();
  return (
    <details>
      <summary>{t('game.campaign.details')}</summary>
      <div className="game-rounds">
        {game.history.map(({ season, count, peak, site }) => (
          <b key={season}>
            <SeasonIcon season={season} />
            {t(`game.seasons.${season}`)}
            <i>
              {'★'.repeat(count)}
              {'☆'.repeat(goals.length - count)}
            </i>
            <small>{label(site)}</small>
            <span data-tone={loadingTone(peak)}>{percent(peak)}</span>
          </b>
        ))}
      </div>
      <Bill game={game} total />
      <h3>
        <UiIcon name="wrench" />
        {t('game.report.bought')}
      </h3>
      {game.selection.owned.length === 0
        ? t('game.stock.none')
        : game.history.flatMap(({ season, bought }) =>
            bought.map((code) => (
              <div className="game-row game-star" key={code}>
                <small>{t(`game.seasons.${season}`)}</small>
                <b>{item(code)}</b>
                <span>{name(code[1] === 'S' ? 'SUBSTATION' : (code[1] as 'A' | 'B'))}</span>
              </div>
            )),
          )}
    </details>
  );
}
function usePanelFocus(game: Game, send: Props['send']) {
  const { phase, watching } = game;
  const windowSteps = watching ? momentWindow(game) : undefined;
  const steps = windowSteps ? windowSteps.end - windowSteps.start + 1 : replay(game).steps;
  return usePlayback(
    phase,
    send,
    steps,
    game.frame - (windowSteps?.start ?? 0),
    watching ? 4000 : 3000,
    watching,
    undefined,
    windowSteps?.start,
  );
}

function useTrialHeading(game: Game) {
  const { t, draw } = useLabels();
  if (game.phase === 'plan') {
    return { label: t('game.plan.peaks'), announcement: '' };
  }
  const { index } = replay(game);
  const day = t('game.clock.season', { n: index, total: game.rules.draws.length });
  const label = t('game.clock.day', { n: day }) + ' · ' + draw(game, index);
  return { label, announcement: index > 1 ? label : '' };
}

function Trial({ game, send, title }: Props & { title: React.Ref<HTMLHeadingElement> }) {
  const { weather } = useLabels();
  const { phase } = game;
  const advice = phase === 'plan' ? planAdvice(game) : undefined;
  const { label, announcement } = useTrialHeading(game);
  return (
    <>
      <div className={phase === 'plan' ? 'game-row forecast-heading' : 'game-row'}>
        <h2 tabIndex={-1} ref={title} aria-describedby={advice ? 'outcome-hint' : undefined}>
          <UiIcon name={phase === 'plan' ? 'load' : 'clock'} />
          {label}
        </h2>
        <output className="world-sr-only">{announcement}</output>
        {phase === 'plan' && game.plan.season === game.season && (
          <small>{weather(game.plan.season, game.plan.hardDay.weather)}</small>
        )}
      </div>
      {phase === 'plan' ? (
        <SeasonPlan game={game} send={send} advice={advice} />
      ) : (
        <Replay game={game} />
      )}
    </>
  );
}
function SeasonPlan({ game, send, advice }: Props & { advice: ReturnType<typeof planAdvice> }) {
  const change = advice?.change;
  const site =
    change && change !== 'full' && change !== 'spread'
      ? tabs.find((tab) => groups[tab].some((code) => code === change))
      : undefined;
  return (
    <>
      {advice && <Advice game={game} {...advice} />}
      <Forecast game={game} />
      <Shop game={game} send={send} initialTab={site ?? 'A'} marked={[site]} />
      <Controls game={game} send={send} marks={change ? [change] : []} />
    </>
  );
}

function Panel({ game, send, end, open }: Props & { end: () => void; open: (game: Game) => void }) {
  const { t, time } = useLabels();
  const { phase } = game;
  const title = usePanelFocus(game, send);
  return (
    <section
      className="game-panel campaign-panel"
      data-phase={phase}
      aria-busy={!ready(game)}
      data-current={game.plan.season === game.season}
    >
      {phase !== 'final' && (
        <ol className="game-steps">
          {(['plan', 'play', 'result'] as const).map((key) => (
            <li key={key} aria-current={phase === key ? 'step' : undefined}>
              {t(`game.steps.${key}`)}
            </li>
          ))}
        </ol>
      )}
      <div className="game-body" key={phase}>
        {(phase === 'plan' || phase === 'play') && <Trial game={game} send={send} title={title} />}
        {phase === 'result' && (
          <SeasonOutcome game={game} title={title} time={time(score(game).worst.worstStep, true)}>
            <Moment game={game} send={send} />
            <Notes game={game} />
          </SeasonOutcome>
        )}
        {phase === 'final' && (
          <YearOutcome
            game={game}
            title={title}
            end={end}
            open={open}
            again={(hint) => send('again', hint)}
          >
            <YearDetails game={game} />
          </YearOutcome>
        )}
      </div>
      {phase === 'plan' && <ForecastLine game={game} />}
      {phase !== 'final' && <ActionButton game={game} send={send} />}
    </section>
  );
}
function ActionButton({ game, send }: Props) {
  const { t } = useLabels();
  const action = game.phase === 'plan' ? 'play' : game.phase === 'play' ? 'skip' : 'next';
  const label = game.error
    ? t(`game.${game.error}`)
    : action === 'next'
      ? nextLabel(game, t)
      : t(`game.${action}`);
  return (
    <PrimaryButton
      icon={action === 'next' ? 'chevronRight' : action}
      disabled={!ready(game) && !game.error}
      onClick={() => send(game.error ? 'retry' : action)}
    >
      {label}
    </PrimaryButton>
  );
}

function nextLabel(game: Game, t: ReturnType<typeof useLabels>['t']) {
  const next = game.rules.seasons[game.history.length + 1]?.season;
  return next && next !== 'AUTUMN' ? t(`game.campaign.${next}`) : t('game.campaign.seeYear');
}
