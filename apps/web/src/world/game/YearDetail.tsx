// SPDX-FileCopyrightText: 2026 Kilovista contributors
// SPDX-License-Identifier: Apache-2.0

import { useEffect, useRef, useMemo, useState, type CSSProperties } from 'react';
import { areaLabel, adviceText, describe, comparisonText } from './year-copy';
import { Verdict, Hint } from './Outcome';
import { PrimaryButton } from '../../ui/PrimaryButton';
import { DayBoard } from './FinaleDays';
import { useLabels } from './WorldGame';
import { advised, startTrial, order } from './finale-state';
import { useAvailability } from './use-rival';
import { begin, initial } from './world-game';
import { planKey } from '../world-campaign';
import type { Source } from './year-replay';
import { type Archive, type Library } from './Years';
import { identity, years, writeYears, type Year } from './year-store';
import { encode } from './year-code';
import { api, changedDays, replayYear, challengeTrial } from './year-replay';
import { adviceKind, cause, field, explain } from './year-field';

type Single = Extract<Archive, { year: Year }>;
type Result = Extract<Archive, { comparison: unknown }>['comparison'];

function inspect({ game, launch }: Library, y: Year, n: number) {
  launch(
    game,
    {
      ...startTrial(game),
      seed: y.seed,
      owned: [],
      added: order.filter((k) => y.finale.items.includes(k)),
      full: y.finale.night === 'full',
      spread: y.finale.timers === 'spread',
      phase: 'day',
      number: n,
    },
    'day',
  );
}
export function Detail(props: Library & { archive: Single }) {
  const { archive, source, open, launch } = props;
  const { year: y, weather, advice } = archive;
  const labels = useLabels(),
    { t } = labels;

  const area = useMemo(() => explain(y.days, weather), [y.days, weather]);
  const [busy, wait] = useState(false);
  const [message, say] = useState('');
  const available = useAvailability(needsRival(advice));
  const action = actionFor(archive);
  const rival = action === 'challenge' && !!available;
  const watch = (n: number) => inspect(props, y, n);
  async function proceed() {
    const entry = history.state;
    if (!area) {
      launch(fresh(source, y.seed));
      return;
    }
    if (!advice) {
      const answer = await api().getRivalAdvice({
        seed: y.seed,
        seasons: y.seasons,
        finale: y.finale,
      });
      if (answer.version !== y.version) {
        throw Error();
      }
      const after = await changedDays(y, answer.change);
      if (history.state === entry) {
        open({ ...archive, advice: { ...answer, after } });
      }
    } else if (advice.change || rival) {
      await resume();
    } else {
      launch(fresh(source, y.seed));
    }
  }
  async function resume() {
    const entry = history.state;
    if (!advice) {
      return;
    }
    const run = await replayYear(source, y);
    if (!run) {
      throw Error();
    }
    if (history.state !== entry) {
      return;
    }
    if (advice.change) {
      launch(run.game, advised(run.trial, { dominant: false, changes: advice.change.changes }));
    } else {
      const trial = await challengeTrial(run.trial);
      if (history.state === entry) {
        launch(run.game, trial, 'rival');
      }
    }
  }
  async function act() {
    wait(true);
    say('');
    try {
      await proceed();
    } catch {
      say(t('years.retry'));
    } finally {
      wait(false);
    }
  }
  const deleting = useRef(false);
  function remove() {
    if (deleting.current) {
      return;
    }
    if (writeYears(years().filter((row) => identity(row) !== identity(y)))) {
      deleting.current = true;
      history.back();
    } else {
      say(t('years.deletedError'));
    }
  }
  return (
    <>
      <YearResult archive={archive} source={source} area={area} />
      <Chart archive={archive} area={area} watch={watch} />
      <output>{busy ? t('years.wait') : message}</output>
      <div className="year-links">
        <CopyCode year={y} />
        <button type="button" onClick={remove}>
          {t('years.delete')}
        </button>
      </div>
      {area && (
        <button type="button" className="year-watch" onClick={() => watch(area.day + 1)}>
          {t('years.watch')}
        </button>
      )}
      <PrimaryButton
        icon="chevronRight"
        onClick={() => {
          if (!busy) {
            void act();
          }
        }}
      >
        {t(buttonKey(action, rival))}
      </PrimaryButton>
    </>
  );
}
function YearResult({
  archive,
  source,
  area,
}: {
  archive: Single;
  source: Source;
  area: ReturnType<typeof explain>;
}) {
  const { year: y, advice } = archive;
  const labels = useLabels();
  const { t } = labels;
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    const h = heading.current;
    if (h) {
      if (advice) {
        h.setAttribute('aria-describedby', 'outcome-hint');
      } else {
        h.removeAttribute('aria-describedby');
      }
      h.focus();
    }
  }, [advice, y.seed, y.date]);
  const stars = source.rules.finale.starLimits.filter((n) => y.safe >= n).length;
  const score = t('future.total', { n: y.safe, days: t('future.days', { count: y.safe }) });
  return (
    <div className="outcome">
      <Verdict
        ref={heading}
        won={stars > 0}
        stars={stars}
        total={3}
        title={t(stars ? 'outcome.won' : 'outcome.lost')}
        line={y.safe === 1000 ? t('years.perfect') : score}
      />
      {advice ? (
        <Hint label={t('outcome.hint')}>{adviceText(labels, advice)}</Hint>
      ) : (
        area && <b>{describe(labels, area)}</b>
      )}
    </div>
  );
}
export function Versus(props: Library & { result: Result }) {
  const { newer, older, worse, saved, credit, rescored } = props.result;
  const labels = useLabels(),
    { t } = labels;
  const night = (i: number) => cause(worse.days[i]!).kind === 'night';
  const group = credit?.days ?? saved;
  const nights = group.every(night);
  const copy = comparisonText(labels, props.result, nights);
  const day = credit ? group[0] : (group.find(night) ?? group[0]);

  function watch(n: number) {
    inspect(props, newer.days[n - 1] !== '.' ? newer : older, n);
  }
  return (
    <>
      <Title text={copy.title} />
      {copy.credit && <b>{copy.credit}</b>}
      <div className="rival-score">
        {[older, newer].map((row, i) => (
          <span key={i}>
            <b title={row.name}>{row.name}</b>
            <strong>{row.safe}</strong>
          </span>
        ))}
      </div>
      <DayBoard days={older.days} other={newer.days} comparison inspect={watch} />
      <div className="rival-key">
        {(['both', 'rivalOnly', 'youOnly', 'missed'] as const).map((k) => (
          <span key={k}>
            <b data-dot={k}>{k === 'both' || k === 'rivalOnly' ? '●' : '○'}</b> {t(`years.${k}`)}
          </span>
        ))}
      </div>
      {rescored && <small>{t('years.same', { name: newer.name })}</small>}
      {day !== undefined && (
        <PrimaryButton icon="play" onClick={() => watch(day + 1)}>
          {t((credit ? nights : night(day)) ? 'years.savedNight' : 'years.savedDay')}
        </PrimaryButton>
      )}
    </>
  );
}
export function Title({ text }: { text: string }) {
  const ref = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    const title = ref.current!;
    function fit() {
      title.style.removeProperty('font-size');
      let size = parseFloat(getComputedStyle(title).fontSize);
      while (
        size > 16 &&
        title.scrollHeight > 2.1 * parseFloat(getComputedStyle(title).lineHeight)
      ) {
        size--;
        title.style.fontSize = size + 'px';
      }
    }
    fit();
    title.focus();
    window.addEventListener('resize', fit);
    return () => window.removeEventListener('resize', fit);
  }, [text]);
  return (
    <h2 tabIndex={-1} ref={ref}>
      {text}
    </h2>
  );
}
export function fresh(source: Source, seed: number) {
  return { ...begin(source.rules, source.cached(planKey(initial(source.rules)))!), seed };
}

function Chart({
  archive,
  area,
  watch,
}: {
  archive: Single;
  area: ReturnType<typeof explain>;
  watch: (n: number) => void;
}) {
  const { year: y, weather, advice } = archive;
  const labels = useLabels(),
    { t } = labels;
  const layout = useMemo(() => field(weather), [weather]);
  const cell = area && layout.positions[area.day];
  const change = advice?.change;
  return (
    <div className="year-chart">
      <div>{t('years.light')}</div>
      <div className="year-field">
        <span>{t('years.frosty')}</span>
        <div className="year-grid">
          <DayBoard layout={layout} days={y.days} gold={advice?.change?.days} inspect={watch} />
          {cell !== undefined && !change && (
            <i
              style={
                {
                  '--leader': (24.5 - (cell % 25)) * 4 + '%',
                  left: (Math.floor(cell / 25) + 0.5) * 2.5 + '%',
                  top: ((cell % 25) + 0.5) * 4 + '%',
                } as CSSProperties
              }
            />
          )}
        </div>
        <span>{t('years.hot')}</span>
      </div>
      <div>{t('years.dark')}</div>
      {area && <AreaScore year={y} area={area} advice={advice} />}
    </div>
  );
}

function buttonKey(action: string, rival: boolean) {
  if (action === 'help') {
    return 'years.help';
  }
  if (action === 'change') {
    return 'rival.try';
  }
  return rival ? 'rival.challenge' : 'years.again';
}

function areaAfter(
  area: NonNullable<ReturnType<typeof explain>>,
  advice: Single['advice'],
  before: number,
) {
  return advice?.after
    ? area.days.filter((i) => advice.after![i] === '.').length
    : before + area.misses.filter((i) => advice?.change?.days.includes(i + 1)).length;
}
function AreaScore({
  year,
  area,
  advice,
}: {
  year: Year;
  area: NonNullable<ReturnType<typeof explain>>;
  advice: Single['advice'];
}) {
  const labels = useLabels(),
    { t } = labels;
  const change = advice?.change;
  const before = area.days.length - area.misses.length;
  const after = areaAfter(area, advice, before);
  const whole = change && after <= before;
  return (
    <>
      <div className="year-label" data-gold={!!change}>
        <strong title={whole ? year.name : undefined}>
          {whole ? year.name : areaLabel(labels, area)}
        </strong>
        <b>
          {whole
            ? '● ' + year.safe + ' → ' + (year.safe + change.gain) + ' / 1000'
            : t('years.safe', {
                safe: change ? '● ' + before + ' → ' + after : before,
                total: area.days.length,
              })}
        </b>
      </div>
      {change && change.days.length !== change.gain && (
        <small>
          {t('years.delta', { saved: change.days.length, lost: change.days.length - change.gain })}
        </small>
      )}
    </>
  );
}
function needsRival(a: Single['advice']) {
  return !!a && !a.change && a.best > 5;
}
function actionFor({ year: y, advice }: Single) {
  if (advice) {
    return adviceKind(advice);
  }
  return y.safe === 1000 ? 'best' : 'help';
}

function CopyCode({ year }: { year: Year }) {
  const { t } = useLabels();
  const [copyLabel, copied] = useState('');
  async function copy() {
    const code = encode(year);
    try {
      await navigator.clipboard.writeText(code);
      copied(t('years.copied'));
    } catch {
      copied(code);
    }
  }
  return (
    <button type="button" onClick={() => void copy()} onBlur={() => copied('')} aria-live="polite">
      {copyLabel || t('years.copy')}
    </button>
  );
}
