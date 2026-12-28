// SPDX-FileCopyrightText: 2026 Kilovista contributors
// SPDX-License-Identifier: Apache-2.0

import type { RivalChange } from '../../api/client';
import { useRivalLabels } from './rival-labels';
import { useCampaignClock } from './campaign-reason';
import type { Ref, ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { useLiveNumbers } from '../../ui/LiveNumber';
import { GoalRow, Hint, Verdict, Ways } from './Outcome';
import { multipleOverloads, yearAdvice, type Change, type Reminder } from './season-advice';
import { score, type Game } from './world-game';

type Props = { game: Game; title: Ref<HTMLHeadingElement>; children: ReactNode };
const prefix = 'game.campaign' as const;
function useCopy() {
  const { t } = useTranslation('world');
  const { percent } = useLiveNumbers();
  const credits = (count: number) => t(`${prefix}.credit`, { count });
  function reminderText(hint: Reminder) {
    const season = t(`future.whenSeason.${hint.season}`);
    if (hint.code === 'spend') {
      return t(`${prefix}.spend`, { season, count: hint.value, amount: credits(hint.value) });
    }
    if (hint.code === 'peak') {
      return t(`${prefix}.peak`, { season, load: percent(hint.value) });
    }
    if (hint.code === 'full') {
      return t(`${prefix}.night`, { season });
    }
    return t(`${prefix}.buy`, { season, site: hint.code[1] });
  }
  return { t, credits, percent, reminderText };
}

export function Advice({
  game,
  change,
  done = false,
  reminder,
  rival,
}: {
  game: Game;
  change?: Change;
  done?: boolean;
  reminder?: Reminder;
  rival?: RivalChange;
}) {
  const { t, credits } = useCopy();
  const { earlier } = useRivalLabels();
  if (reminder || !change) {
    const code = reminder?.code;
    const key = code === 'TA' || code === 'TB' ? 'buy' : code;
    return (
      <Hint label={t('outcome.hint')} done={done}>
        {rival ? earlier(rival, true) : t(`game.campaign.plan.${key!}`, { site: code?.[1] })}
      </Hint>
    );
  }
  const season =
    game.phase === 'plan' ? game.season : game.rules.seasons[game.history.length + 1]!.season;
  const before = t(`${prefix}.before`, { season: t(`future.whenSeason.${season}`) });
  if (change === 'spread') {
    return (
      <Hint label={before} done={done}>
        {t('game.campaign.spread', { amount: credits(game.rules.spreadFee) })}
      </Hint>
    );
  }
  const names = {
    CA: 'coordination',
    CB: 'coordination',
    BA: 'battery',
    BB: 'battery',
    BS: 'central',
    TA: 'transformer',
    TB: 'transformer',
    IA: 'inverters',
    IB: 'inverters',
  } as const;
  return (
    <Hint label={before} done={done}>
      {change === 'full'
        ? t(`${prefix}.half`)
        : t(`${prefix}.best`, {
            item: t(`${prefix}.${names[change]}`, { site: change[1] }),
            amount: credits(game.rules.prices[change]),
          })}
    </Hint>
  );
}

const causes = {
  estate: ['estate', 'mostEstate'],
  station: ['station', 'mostStation'],
  block: ['block', 'mostBlock'],
  solar: ['solar', 'mostSolar'],
  reverse: ['reverse', 'mostReverse'],
} as const;

function useCause(game: Game, time: string, worst: Game['plan']['days'][number]) {
  const { t } = useTranslation('world');
  const { explain } = useCampaignClock();
  if (game.plan.reason) {
    return explain(game.plan.reason);
  }
  const site = worst.worstSite;
  const place = { A: 'estate', B: 'estate', BLOCK: 'block', SUBSTATION: 'station' } as const;
  const exporting = worst.sites[site][worst.worstStep]! < 0;
  const kind = place[site];
  const key = exporting ? (kind === 'estate' ? 'solar' : 'reverse') : kind;
  const cause = causes[key][multipleOverloads(game) ? 1 : 0];
  return t(`game.campaign.${cause}`, { site: kind === 'estate' ? site : t(kind), time });
}

function SeasonGoals({
  game,
  time,
  result,
}: {
  game: Game;
  time: string;
  result: ReturnType<typeof score>;
}) {
  const { t, credits, percent } = useCopy();
  const { stars, worst, cars, left } = result;
  const [grid, ready, reserve] = stars;
  const cause = useCause(game, time, worst);
  const missed = stars.indexOf(false);
  return (
    <div>
      <GoalRow
        season
        state={grid ? 'ok' : 'no'}
        name={t('game.goals.grid')}
        value={percent(worst.worstRelativeLoading)}
        why={grid ? undefined : cause}
      />
      <GoalRow
        season
        state={ready ? 'ok' : 'no'}
        name={t('game.goals.cars')}
        value={t('game.clock.season', { n: cars.carsReady, total: cars.carsTotal })}
        why={
          missed === 1 ? t(`${prefix}.miss`, { count: cars.carsTotal - cars.carsReady }) : undefined
        }
      />
      <GoalRow
        season
        state={reserve ? 'ok' : 'no'}
        name={t('game.goals.reserve')}
        value={
          !reserve && missed !== 2 ? left + ' / ' + credits(game.rules.reserve) : credits(left)
        }
        why={
          missed === 2
            ? t(`${prefix}.reserve`, {
                count: game.rules.reserve,
              })
            : undefined
        }
      />
    </div>
  );
}

export function SeasonOutcome({
  game,
  title,
  time,
  children,
  result = score(game),
}: Props & { time: string; result?: ReturnType<typeof score> }) {
  const { t } = useCopy();
  const { stars, count } = result;
  const [grid, ready, reserve] = stars;

  const n = game.history.length + 1;
  const total = game.rules.seasons.length;
  const line =
    count < stars.filter(Boolean).length
      ? t(`${prefix}.cap`)
      : grid && ready && !reserve
        ? t(`${prefix}.short`)
        : t(`${prefix}.round`, {
            season: t(`game.seasons.${game.season}`),
            position: t('game.clock.season', { n, total }),
          });
  const verdict = !grid
    ? 'game.campaign.failed'
    : !ready
      ? 'outcome.lost'
      : count === 3
        ? 'outcome.won'
        : 'game.campaign.held';
  return (
    <div className="outcome">
      <Verdict
        ref={title}
        won={!!grid && !!ready}
        title={t(verdict)}
        stars={count}
        total={3}
        line={line}
      />
      <SeasonGoals game={game} time={time} result={result} />
      {children}
      {!grid && n < total && (
        <div className="season-slot" aria-live="polite" data-pending={game.advice === undefined}>
          {game.advice && <Advice game={game} change={game.advice} />}
        </div>
      )}
    </div>
  );
}

function YearTiles({
  game,
  clear,
  hint,
}: {
  game: Game;
  clear: boolean;
  hint: Reminder | undefined;
}) {
  const { history, rules } = game;
  const { t, percent, credits, reminderText } = useCopy();
  return (
    <>
      <div className="year-tiles">
        {history.map(({ season, peak, left }) => (
          <GoalRow
            season
            key={season}
            state={peak > 1 ? 'no' : 'ok'}
            name={t(`game.seasons.${season}`)}
            value={clear && left < rules.reserve ? t(`${prefix}.noReserve`) : percent(peak)}
          />
        ))}
      </div>
      {hint ? (
        <Hint label={t('outcome.hint')}>{reminderText(hint)}</Hint>
      ) : (
        history.some((row) => row.left < rules.reserve) && (
          <Hint label={t('outcome.hint')}>
            {t(`${prefix}.keep`, { amount: credits(rules.reserve) })}
          </Hint>
        )
      )}
    </>
  );
}

export function YearOutcome({
  game,
  title,
  children,
  again,
  open,
  end,
}: Props & {
  again: (hint?: Reminder) => void;
  open: (game: Game) => void;
  end: () => void;
}) {
  const { t } = useTranslation('world');
  const { history } = game;
  const stars = history.reduce((sum, row) => sum + row.count, 0);
  const total = history.length;
  const n = history.filter((row) => row.peak > 1).length;
  const hint = yearAdvice(game);
  const verdict = n
    ? 'game.campaign.failed'
    : stars === 3 * total
      ? 'outcome.won'
      : 'game.campaign.held';
  const line = n === 0 ? 'clear' : n === total ? 'every' : 'some';
  const replay = {
    icon: 'refresh',
    onClick: () => again(hint),
    children: t('outcome.replay'),
  } as const;
  const future = {
    icon: 'chevronRight',
    onClick: () => open(game),
    children: t('future.title'),
  } as const;
  const quiet = n ? future : replay;
  return (
    <div className="outcome">
      <Verdict
        ref={title}
        won={!n}
        title={t(verdict)}
        stars={stars}
        total={3 * total}
        line={t(`${prefix}.${line}`, { n, total })}
      />
      <YearTiles game={game} clear={!n} hint={hint} />
      {children}
      <Ways primary={n ? replay : future}>
        <button type="button" onClick={quiet.onClick}>
          {quiet.children}
        </button>
        <button type="button" onClick={end}>
          {t('game.end')}
        </button>
      </Ways>
    </div>
  );
}
