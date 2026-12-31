// SPDX-FileCopyrightText: 2026 Kilovista contributors
// SPDX-License-Identifier: Apache-2.0

import { useTranslation } from 'react-i18next';
import type { RivalAnswer, RivalStatus } from '../../api/client';
import { useEffect, useMemo, useState } from 'react';
import { Verdict, GoalRow, Hint, Ways } from './Outcome';
import { useLabels } from './WorldGame';
import type { Game } from './world-game';
import { Dots } from './FinaleDays';
import { chips, dot, seasons, raceProgress } from './finale-state';
import type { Controller } from './use-finale';
import { useAvailability } from './use-rival';
import { useRivalLabels } from './rival-labels';
import { savedSeason, savingVerb } from './year-copy';
import './Rival.css';

type Props = { ctrl: Controller };
type Change = RivalAnswer['changes'][number];

export function Challenge({ ctrl, game }: Props & { game: Game }) {
  const { t } = useLabels();
  const available = useAvailability();
  return (
    <button
      type="button"
      className="tutorial-link"
      disabled={!available}
      onClick={() => ctrl.challenge(game)}
    >
      {t(available === false ? 'rival.away' : 'rival.challenge')}
    </button>
  );
}
function Track({ state }: { state: RivalStatus }) {
  const progress = raceProgress(state);
  const count = Math.ceil(108 * Math.sqrt(state.plansLeft / state.plansStart));
  return (
    <div className="race-track" aria-hidden="true">
      <div style={{ left: progress * 34 + '%' }}>
        {Array.from({ length: count }, (_, i) => {
          const lane = (i * 5) % 13;
          const rank = Math.floor(i / 13);
          const x = 88 - Math.abs(6 - lane) * 4 - rank * 9 + (lane % 2) * 3;
          return (
            <i
              key={i}
              style={{
                top: ((lane + 0.5) * 100) / 13 + '%',
                left: x + '%',
                animationDelay: -(i % 11) * 0.19 + 's',
              }}
            />
          );
        })}
        <b />
      </div>
    </div>
  );
}
export function RivalPanel({ ctrl }: Props) {
  const answer = ctrl.rival.state?.answer;
  return (
    <>
      <div className={answer ? 'game-body outcome' : 'game-body'}>
        {answer ? <Comparison ctrl={ctrl} answer={answer} /> : <Race ctrl={ctrl} />}
      </div>
      <RivalActions ctrl={ctrl} answer={answer} />
    </>
  );
}
function Race({ ctrl }: Props) {
  const { t, i18n } = useTranslation('world');
  const { waiting, state } = ctrl.rival;
  const formatter = useMemo(() => new Intl.NumberFormat(i18n.language), [i18n.language]);
  const number = (n: number) => formatter.format(n).replaceAll(' ', ' ');
  return (
    <div className="race">
      <header>
        <h2 tabIndex={-1}>{t(waiting ? 'rival.wait' : 'rival.play')}</h2>
        {t('rival.rules')}
      </header>
      {state && (
        <>
          <div className="race-plans">
            {t('rival.plans', { count: state.plansStart, n: number(state.plansStart) })}
            {state.round > 1 && (
              <>
                {' '}
                <span>›</span> <strong>{number(state.plansLeft)}</strong> {t('rival.left')}
              </>
            )}
          </div>
          <Track state={state} />
          <div className="race-best">
            {state.bestDays > 0 && (
              <>
                {t('rival.best')} <strong>{state.bestSafe}</strong> / {number(state.bestDays)}
              </>
            )}
          </div>
        </>
      )}
    </div>
  );
}

function useAdvice(answer?: RivalAnswer | null) {
  const { t } = useTranslation('world');
  const { label, earlier } = useRivalLabels();
  const first = answer?.changes[0];
  function benefit(item: string, reason: RivalAnswer['reason']) {
    if (reason && reason.causeDays > 0) {
      const night = reason.cause.endsWith('night peak');
      const season = savedSeason(
        t,
        reason.season as (typeof seasons)[number],
        reason.causeDays,
        night,
      );
      const text = t(night ? 'rival.nights' : 'rival.saved', {
        item,
        season,
        count: reason.causeDays,
      });
      return savingVerb(t, text, first?.enabled ? first.item : '');
    }
    return t('rival.tryItem', { item });
  }
  function describe(change: Change) {
    if (change.enabled && change.item.startsWith('W')) {
      return t('rival.insulating', { estate: change.item[1] });
    }
    if (change.item === 'spread') {
      return t(change.enabled ? 'years.spread' : 'years.sync');
    }
    const text = label(change);
    if (change.item === 'night') {
      return text;
    }
    return change.enabled ? text.slice(2) : t('rival.remove', { item: text.slice(2) });
  }
  function sentence() {
    if (!answer || answer.playerWins) {
      return '';
    }
    const item = describe(first!);
    if (answer.stage === 'YEAR') {
      return earlier(first!);
    }
    if (!answer.dominant && answer.changes.length > 1) {
      return t('rival.together', { count: answer.changes.length });
    }
    return benefit(item, answer.reason);
  }
  function chip(c: Change) {
    return answer?.stage === 'YEAR' && c.when !== 'FINALE'
      ? t(`game.seasons.${c.when as (typeof seasons)[number]}`) + ' · ' + label(c)
      : label(c);
  }
  return { label: chip, sentence: sentence() };
}

function resultLine(a: RivalAnswer) {
  if (a.playerWins) {
    return a.player.safe === a.best.safe ? 'rival.each' : 'rival.tie';
  }
  return a.player.stars < a.score.stars ? 'rival.moreStars' : 'rival.moreDays';
}
function Comparison({ ctrl, answer: a }: Props & { answer: RivalAnswer }) {
  const { t } = useLabels();
  const { sentence, label } = useAdvice(a);
  const { visible, more } = chips(a);
  const [phone, resize] = useState(() => matchMedia('(width < 900px)').matches);
  useEffect(() => {
    const query = matchMedia('(width < 900px)');
    const update = () => resize(query.matches);
    query.addEventListener?.('change', update);
    return () => query.removeEventListener?.('change', update);
  }, []);
  const other = a.playerWins ? a.best : a.score;
  function row(name: string, key: 'stars' | 'safe') {
    const you = a.player[key],
      rival = other[key];
    const close = key === 'safe' && Math.abs(you - rival) <= 5;
    const lostOnDays = !a.playerWins && a.player.stars === other.stars;
    return (
      <GoalRow
        name={name}
        state={close && !lostOnDays ? 'plain' : you >= rival ? 'ok' : 'no'}
        value={t('rival.you') + ' ' + you + ' · ' + t('rival.name') + ' ' + rival}
      />
    );
  }
  const used = new Set(Array.from(a.playerDays, (c, i) => dot(c, a.rivalDays[i]!)));
  return (
    <>
      <Verdict
        ref={null}
        won={a.playerWins}
        title={t(a.playerWins ? 'rival.win' : 'rival.lost')}
        line={t(resultLine(a))}
      />
      <div>
        {row(t(phone ? 'rival.short' : 'rival.stars'), 'stars')}
        {row(t('rival.days'), 'safe')}
      </div>
      {!a.playerWins && <Hint label={t('outcome.hint')}>{sentence}</Hint>}
      {!a.playerWins && (
        <div className="rival-chips" data-dominant={a.dominant}>
          {visible.map((c) => (
            <span key={c.when + c.item}>{label(c)}</span>
          ))}
          {more > 0 && <b>{t('rival.more', { n: more })}</b>}
        </div>
      )}
      <Dots ctrl={ctrl} count={1000} />
      <div className="rival-key">
        {(['both', 'rivalOnly', 'youOnly', 'missed'] as const).map(
          (k) =>
            used.has(k) && (
              <span key={k}>
                <b data-dot={k}>{k === 'both' || k === 'rivalOnly' ? '●' : '○'}</b>{' '}
                {t(`rival.${k}`)}
              </span>
            ),
        )}
      </div>
    </>
  );
}
function RivalActions({ ctrl, answer: a }: Props & { answer?: RivalAnswer | null }) {
  const { t } = useLabels();
  if (!a) {
    return (
      <button type="button" className="tutorial-link" onClick={() => history.back()}>
        {t('rival.cancel')}
      </button>
    );
  }
  const local = !a.playerWins && a.stage === 'FINALE';
  const year = () => ctrl.remember(!a.playerWins && !local ? a.changes[0] : undefined);
  return (
    <div className="outcome">
      <Ways
        primary={{
          icon: local ? 'sliders' : 'refresh',
          onClick: local ? ctrl.tryAdvice : year,
          children: local
            ? t(a.dominant || a.changes.length === 1 ? 'rival.try' : 'rival.tryAll')
            : t('outcome.replay'),
        }}
      >
        <button type="button" onClick={() => history.back()}>
          {t('rival.back')}
        </button>
        {local && (
          <button type="button" onClick={year}>
            {t('outcome.replay')}
          </button>
        )}
      </Ways>
    </div>
  );
}
