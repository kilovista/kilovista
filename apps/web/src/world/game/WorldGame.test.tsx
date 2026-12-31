// SPDX-FileCopyrightText: 2026 Kilovista contributors
// SPDX-License-Identifier: Apache-2.0

import { WorldFeeders } from '../WorldFeeders';
import { seasonalLight } from '../world-light';
import { DistrictMap } from '../DistrictMap';
import { act, fireEvent, renderHook, render, screen } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { useReducer } from 'react';
import { i18n } from '../../i18n';
import { bundledWorld } from '../world-preview';
import { frame } from './WorldGame';
import { SeasonOutcome } from './CampaignOutcome';
import { score, advance, begin, initial, ready, type Game, type Action } from './world-game';

import { rules, answer } from './campaign.test-support';
const openFinale = vi.fn<(game: Game) => void>();
const start = begin(rules, answer(initial(rules)));
function update(game: Game, action: Action) {
  const next = advance(game, action);
  return ready(next) ? next : { ...next, plan: answer(next.selection) };
}

const base = bundledWorld.load({ nightShare: 1, timers: 'SYNCHRONISED', batteryShare: 0 });
it('ends the campaign from the logo', () => {
  const end = vi.fn<() => void>();
  render(frame(start, base, 0, end).header);
  fireEvent.click(screen.getByRole('link', { name: /Kilovista/ }));
  expect(end).toHaveBeenCalledOnce();
});
function Campaign({ initialGame = start }: { initialGame?: Game }) {
  const [game, send] = useReducer(update, initialGame);
  const { Panel, header, tags, news } = frame(game, base, 0, vi.fn());
  return (
    <>
      {header}
      {news}
      {tags}
      <Panel open={openFinale} end={vi.fn<() => void>()} game={game} send={send} />
    </>
  );
}

afterEach(async () => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  await i18n.changeLanguage('en');
});

it('keeps collapsed controls closed when the plan changes on a wide screen', () => {
  vi.stubGlobal('innerWidth', 1080);
  render(<Campaign />);
  const controls = document.querySelector<HTMLDetailsElement>('.game-controls')!;
  expect(controls.open).toBe(true);
  controls.open = false;
  fireEvent(controls, new Event('toggle'));
  fireEvent.click(screen.getAllByRole('button', { name: /battery/ })[0]!);
  expect(screen.getByText('80 homes')).toBeInTheDocument();
  expect(controls.open).toBe(false);
  fireEvent.click(controls.querySelector('summary')!);
  expect(controls.open).toBe(true);
});

it('updates the plan, replays all draws and focuses the worst result', () => {
  vi.useFakeTimers();
  vi.stubGlobal('matchMedia', () => ({ matches: false }));
  render(<Campaign />);
  fireEvent.click(screen.getAllByRole('button', { name: /battery/ })[0]!);
  expect(screen.getByText('80 homes')).toBeInTheDocument();
  expect(screen.getByText('60 homes')).toBeInTheDocument();
  expect(screen.getAllByText('60%')[0]).toBeInTheDocument();
  const current = () => document.querySelector('.game-steps [aria-current=step]');
  expect(current()).toHaveTextContent('Plan');
  fireEvent.click(screen.getByText('Play season'));
  expect(current()).toHaveTextContent('Test days');
  const progress = screen.getByRole('progressbar');
  expect(progress).toHaveAttribute('max', '288');
  expect(screen.getByText(/Day 1 of 3/)).toBeInTheDocument();
  void act(() => vi.advanceTimersByTime(3000));
  expect(progress).toHaveAttribute('value', '97');
  expect(document.querySelector('[data-check=passed]')).toHaveTextContent('Day 1');
  const heading = screen.getByRole('heading', { name: /cloudy day/ });
  expect(heading).not.toHaveAttribute('aria-live');
  expect(document.querySelector('output.world-sr-only')).toHaveTextContent(/cloudy day/);
  void act(() => vi.advanceTimersByTime(3000));
  expect(document.querySelector('[data-check=overload]')).toHaveTextContent('Day 2');
  expect(heading).toHaveTextContent(/Day 3 of 3/);
  expect(document.querySelector('output.world-sr-only')).toHaveTextContent(/Day 3 of 3/);
  void act(() => vi.advanceTimersByTime(3000));
  expect(current()).toHaveTextContent('Result');
  expect(screen.getByText('The grid failed')).toHaveFocus();
  expect(screen.getByText(/Transformer A was overloaded most, at 22:00/)).toBeInTheDocument();
  fireEvent.click(screen.getByText('Watch it'));
  const slider = screen.getByRole('slider');
  expect(slider).toHaveAttribute('aria-valuetext', '20:00');
  void act(() => vi.advanceTimersByTime(1000));
  expect(slider).toHaveAttribute('aria-valuetext', '21:00');
  fireEvent.change(slider, { target: { value: '47' } });
  void act(() => vi.advanceTimersByTime(4100));
  expect(slider).toHaveAttribute('aria-valuetext', '23:45');
  fireEvent.click(screen.getByText('Watch it'));
  void act(() => vi.advanceTimersByTime(4000));
  expect(slider).toHaveAttribute('aria-valuetext', '22:00');
  fireEvent.click(screen.getByText('Watch it'));
  const clear = vi.spyOn(window, 'clearInterval');
  fireEvent.click(screen.getByText('On to winter'));
  expect(clear).toHaveBeenCalledOnce();
  clear.mockRestore();
  expect(screen.getByText('Owned').closest('button')).toBeDisabled();
});

it('skips motion and totals four bills in Polish', async () => {
  await i18n.changeLanguage('pl');
  vi.stubGlobal('matchMedia', () => ({ matches: true }));
  render(<Campaign />);
  fireEvent.click(screen.getByText('Zagraj sezon'));
  for (let i = 1; i < 4; i++) {
    fireEvent.click(screen.getByText(/Przejdź do/i));
    fireEvent.click(screen.getByText('Zagraj sezon'));
  }
  fireEvent.click(screen.getByText('Zobacz wynik roku'));
  expect(screen.getByText(/492/)).toBeInTheDocument();
  fireEvent.click(screen.getByText('Zagraj rok jeszcze raz'));
  expect(screen.getByText(/Jesień/)).toBeInTheDocument();
});

it('uses hard day charge after purchase, then each draw and the worst day for replay', () => {
  const pending = advance(start, 'BA');
  const scene = (state: Game) => frame(state, base, 0, vi.fn());
  expect(scene(pending).mood.equipment).toContain('BA');
  expect(scene(pending).mood.charge?.A).toBeUndefined();
  const game = update(start, 'BA');
  game.plan.hardDay.charge = { A: [45] };
  game.plan.days.forEach((day, index) => {
    day.charge = { A: Array<number>(96).fill(index * 10) };
  });
  const plan = scene(game);
  const chargeA = (view: ReturnType<typeof scene>, step = 0) => view.mood.charge?.A?.[step];
  expect(chargeA(plan)).toBe(45);
  const view = render(plan.tags);
  const marker = screen.getByRole('img', { name: 'battery, charge 45%' });
  expect(screen.getByText('Community battery').closest('[aria-hidden="true"]')).not.toBeNull();
  expect(marker.closest('[aria-live]')).toBeNull();
  const play = advance(game, 'play');
  expect(chargeA(scene(play))).toBe(10);
  expect(chargeA(scene(advance(play, 192)))).toBe(30);
  const result = advance(play, 'skip');
  expect(chargeA(scene(result), 40)).toBe(20);
  const winter = scene(advance(result, 'next'));
  view.rerender(winter.tags);
  expect(screen.queryByRole('img', { name: /battery, charge/ })).toBeNull();
  const replay = scene(advance(result, 'watch'));
  view.rerender(replay.tags);
  expect(screen.getByRole('img', { name: 'battery, charge 20%' })).toBeInTheDocument();
});

it('leaves summer charge off the year result', () => {
  const summer = update(
    { ...start, season: 'SUMMER', selection: { ...start.selection, season: 'SUMMER' } },
    'BS',
  );
  summer.plan.days[2]!.charge = { SUBSTATION: Array<number>(96).fill(0) };
  const year = frame({ ...summer, phase: 'final' }, base, 0, vi.fn());
  expect(year.mood.equipment).toContain('BS');
  expect(year.mood.charge).toBeUndefined();
  render(year.tags);
  expect(screen.queryByRole('img', { name: /battery, charge/ })).toBeNull();
});

it('projects only current alarms, equipment and result focus into scene mood', () => {
  const game = update(start, 'BA');
  const mood = (state: typeof game) => frame(state, base, 0, vi.fn()).mood;
  expect(mood(game)).toEqual({
    season: 'AUTUMN',
    equipment: ['BA'],
    charge: {},
    panels: 0.4,
    added: ['BA'],
    summary: false,
  });
  const replay = advance(game, 'play');
  expect(mood(advance(replay, 96))).toMatchObject({ alarm: 'A', focus: undefined });
  const result = advance(replay, 'skip');
  expect(mood(result)).toMatchObject({ alarm: 'A', focus: 'A' });
  expect(mood(advance(result, 'next'))).toEqual({
    season: 'WINTER',
    summary: false,
    equipment: ['BA'],
    panels: 0.65,
    added: [],
  });
});

it('switches shops by keyboard and hides timers with both coordinators', () => {
  render(<Campaign />);
  fireEvent.click(screen.getByRole('button', { name: /Charging coordination/ }));
  fireEvent.keyDown(screen.getByRole('tab', { name: 'Estate A' }), { key: 'ArrowRight' });
  expect(screen.getByRole('tab', { name: 'Estate B' })).toHaveFocus();
  fireEvent.click(screen.getByRole('button', { name: /Charging coordination/ }));
  expect(screen.queryByText('Timers')).toBeNull();
  fireEvent.click(screen.getByRole('tab', { name: 'Substation' }));
  expect(screen.getByRole('button', { name: /credits short/ })).toBeDisabled();
});

it.each([
  [0, 0, 8, 1.2],
  [95, 87, 95, -0.9],
  [40, 32, 48, -1.2],
])('watches a clipped window at step %i', (peak, first, last, value) => {
  const plan = answer(initial(rules));
  const day = plan.days[2]!;
  day.worstStep = peak;
  day.worstRelativeLoading = Math.abs(value);
  plan.gridStar = Math.abs(value) <= 1;
  day.sites.A.fill(0.5);
  day.sites.A[peak] = value;
  const result = advance(advance(begin(rules, plan), 'play'), 'skip');
  const watching = advance(result, 'watch');
  expect(watching.frame).toBe(first);
  expect(advance(watching, last - first).frame).toBe(last);
  const stopped = advance(watching, { scrub: first + 1 });
  expect(advance(stopped, 10)).toBe(stopped);
  const scene = frame(stopped, base, 0, vi.fn());
  expect(scene.step).toBe(first + 1);
  expect(scene.mood).toMatchObject({ focus: 'A', alarm: undefined });
  const returned = advance(advance(stopped, 'watch'), last - first + 1);
  expect(returned.frame).toBe(peak);
  const final = frame(returned, base, 0, vi.fn());
  expect(final.district.campaignFlow?.[0]?.[peak]).toBe(value);
  expect(final.mood.alarm).toBe(plan.gridStar ? undefined : 'A');
  const next = advance(watching, 'next');
  expect(next.watching).toBeUndefined();
  expect(advance(next, 10)).toBe(next);
  expect(next.history[0]).toMatchObject({ site: 'A', peak: Math.abs(value) });
});

it('announces the award independently from the ticked goals', () => {
  const game = update(update(start, 'play'), 'skip');
  const result = { ...score(game), count: 1 };
  const { container } = render(
    <SeasonOutcome game={game} title={null} time="22:00" result={result}>
      {null}
    </SeasonOutcome>,
  );
  expect(
    screen.getByRole('heading', { name: 'The grid failed, 1 of 3 stars' }),
  ).toBeInTheDocument();
  expect(container.querySelectorAll('[data-state=ok]')).toHaveLength(2);
});

it('marks a fresh suggestion on the correct tab and keeps it through the purchase', () => {
  const game: Game = { ...start, advice: 'BB', reminder: { season: start.season, code: 'TA' } };
  const { Panel } = frame(game, base, 0, vi.fn());
  const props = { send: vi.fn<(action: Action) => void>(), end: vi.fn<() => void>() };
  const view = render(<Panel open={openFinale} game={game} {...props} />);
  expect(screen.getByRole('tab', { name: 'Estate B' })).toHaveAttribute('aria-selected', 'true');
  expect(screen.getByRole('heading', { level: 2 })).toHaveAccessibleDescription(
    /battery for Estate B/,
  );
  expect(screen.getByRole('button', { name: /battery/ })).toHaveAttribute('data-advice', 'true');
  view.rerender(<Panel open={openFinale} game={update(game, 'BB')} {...props} />);
  expect(screen.getByText(/battery for Estate B/)).toBeInTheDocument();
  expect(view.container.querySelector('.outcome-hint')).toHaveAttribute('data-done', 'true');
});

it('offers the finale after a clear year and exits from the quiet action', () => {
  const game: Game = {
    ...start,
    phase: 'final',
    history: rules.seasons.map(({ season }) => ({
      season,
      selection: { ...start.selection, season },
      bought: [],
      site: 'A',
      peak: 1,
      left: 8,
      step: 40,
      exporting: false,
      count: 3,
      bill: 1,
    })),
  };
  const end = vi.fn<() => void>();
  const { Panel } = frame(game, base, 0, end);
  render(
    <Panel open={openFinale} end={end} game={game} send={vi.fn<(action: Action) => void>()} />,
  );
  expect(screen.getByRole('heading', { name: 'You did it!, 12 of 12 stars' })).toHaveFocus();
  expect(screen.getByText('12 of 12 ★')).toBeInTheDocument();
  fireEvent.click(screen.getByText('Riverside in five years'));
  expect(openFinale).toHaveBeenCalledWith(game);
  expect(screen.getByText('Play the year again')).toBeInTheDocument();
  fireEvent.click(screen.getByText('End game'));
  expect(end).toHaveBeenCalledOnce();
});

it.each([
  ['A', -1.2, 'Solar panels in Estate A sent too much power back'],
  ['B', 1.2, 'Transformer B was overloaded'],
  ['BLOCK', 1.2, 'Block C was overloaded'],
  ['SUBSTATION', 1.2, 'The substation was overloaded'],
] as const)('names the failed site %s and explains only the first miss', (site, value, message) => {
  const game = begin(rules, answer(initial(rules)));
  game.cash = 1;
  const worst = game.plan.days[2]!;
  worst.worstSite = site;
  worst.sites = { ...game.plan.days[1]!.sites, [site]: Array(96).fill(value) };
  const { container } = render(
    <SeasonOutcome game={game} title={null} time="22:00">
      {null}
    </SeasonOutcome>,
  );
  expect(container.querySelector('.outcome-cause')).toHaveTextContent(message);
  expect(container.querySelectorAll('.outcome-cause')).toHaveLength(1);
  expect(container.querySelectorAll('[data-state=no]')).toHaveLength(2);
});

it('explains missed departures and a reserve-only loss separately', () => {
  const game = begin(rules, answer(initial(rules)));
  game.plan.gridStar = true;
  game.plan.carsStar = false;
  game.plan.days[1]!.carsReady = 1;
  const result = () => (
    <SeasonOutcome game={game} title={null} time="22:00">
      {null}
    </SeasonOutcome>
  );
  const view = render(result());
  expect(screen.getByText('2 cars were not ready to leave.')).toBeInTheDocument();
  game.plan.carsStar = true;
  game.plan.days[1]!.carsReady = 3;
  game.cash = 1;
  view.rerender(result());
  expect(screen.getByText(/The grid held, but the reserve ran out/)).toBeInTheDocument();
  expect(screen.getByText('1 credit')).toBeInTheDocument();
});

it('sends the first overloaded season’s reminder code on replay', () => {
  const game = advance(update(update(start, 'play'), 'skip'), 'next');
  game.phase = 'final';
  game.plan = answer(game.selection);
  const { Panel } = frame(game, base, 0, vi.fn());
  const send = vi.fn<(action: Action, reminder?: Game['reminder']) => void>();
  render(<Panel open={openFinale} end={vi.fn<() => void>()} game={game} send={send} />);
  fireEvent.click(screen.getByText('Play the year again'));
  expect(send).toHaveBeenCalledWith('again', { code: 'TA', season: 'AUTUMN' });
});

it.each([
  [{ code: 'TA' }, 'buy the bigger transformer for Estate A.'],
  [{ code: 'spend', value: 88 }, 'spend spare credits on upgrades.'],
  [{ code: 'peak', value: 1.2 }, 'plan purchases for the peak load.'],
  [{ code: 'full' }, 'set night charging to 50%.'],
] as const)('uses short plan copy for %o', (hint, expected) => {
  const game: Game = { ...start, reminder: { ...hint, season: start.season } };
  const { Panel } = frame(game, base, 0, vi.fn());
  const view = render(
    <Panel
      open={openFinale}
      game={game}
      end={vi.fn<() => void>()}
      send={vi.fn<(action: Action) => void>()}
    />,
  );
  expect(view.container.querySelector('.outcome-hint')).toHaveTextContent('Hint: ' + expected);
});

it('uses a singular pronoun for a single remaining credit', () => {
  const t = i18n.getFixedT('pl', 'world');
  const amount = t('game.campaign.credit', { count: 1 });
  expect(t('game.campaign.spend', { season: 'Jesienią', amount, count: 1 })).toContain('wydaj go');
  expect(t('game.campaign.reserve', { count: 2 })).toContain('2 kredyty.');
});

it.each([
  [43, 'zostały Ci 43 kredyty'],
  [88, 'zostało Ci 88 kredytów'],
] as const)('declines autumn savings of %i', async (income, expected) => {
  await i18n.changeLanguage('pl');
  const game = advance(update(update(start, 'play'), 'skip'), 'next');
  game.rules = { ...rules, seasons: rules.seasons.map((row) => ({ ...row, income })) };
  game.history[0]!.site = 'SUBSTATION';
  game.phase = 'final';
  game.plan = answer(game.selection);
  const { Panel } = frame(game, base, 0, vi.fn());
  const view = render(
    <Panel
      open={openFinale}
      game={game}
      end={vi.fn<() => void>()}
      send={vi.fn<(action: Action) => void>()}
    />,
  );
  expect(view.container.querySelector('.outcome-hint')).toHaveTextContent(expected);
});

it('stays on B when buying IB makes the TB reminder unaffordable', () => {
  const initialGame: Game = {
    ...start,
    cash: 88,
    rules: { ...rules, prices: { ...rules.prices, IB: 50, TB: 50 } },
    reminder: { season: start.season, code: 'TB' },
  };
  const { container } = render(<Campaign initialGame={initialGame} />);
  expect(container.querySelector('.outcome-hint')).toBeVisible();
  fireEvent.click(screen.getByRole('button', { name: /inverters/i }));
  expect(container.querySelector('.outcome-hint')).toBeNull();
  expect(screen.getByRole('tab', { name: 'Estate B' })).toHaveAttribute('aria-selected', 'true');
  expect(container.querySelector('[data-reserve=true]')).toBeVisible();
});

it.each(['en', 'pl'])('separates goals from awards in %s', async (language) => {
  await i18n.changeLanguage(language);
  const en = language === 'en';
  const cap = en
    ? 'An overloaded grid earns 1 star at most.'
    : 'Przeciążona sieć daje najwyżej 1 gwiazdkę.';
  for (const [bits, count] of [0, 1, 1, 1, 1, 2, 2, 3].entries()) {
    const gridStar = !!(bits & 4);
    const carsStar = !!(bits & 2);
    const reserve = !!(bits & 1);
    const game = { ...start, cash: reserve ? 2 : 1, plan: { ...start.plan, gridStar, carsStar } };
    expect(score(game)).toMatchObject({ stars: [gridStar, carsStar, reserve], count });
    const view = render(
      <SeasonOutcome game={game} title={null} time="22:00">
        {null}
      </SeasonOutcome>,
    );
    expect(view.container.textContent?.includes(cap)).toBe(bits === 3);
    const labels = view.container.querySelectorAll('.outcome-row .world-sr-only');
    expect(Array.from(labels, (node) => node.textContent)).toEqual(
      [gridStar, carsStar, reserve].map((ok) =>
        en ? (ok ? 'Met' : 'Not met') : ok ? 'Spełniony' : 'Niespełniony',
      ),
    );
    view.unmount();
  }
});

it('shows pending circles then reports individual goals in the header', () => {
  const header = (game: Game) => frame(game, base, 0, vi.fn()).header;
  const view = render(header(start));
  const banner = screen.getByRole('banner');
  expect(banner.querySelectorAll('.ui-icon.pending')).toHaveLength(3);
  expect(banner).not.toHaveTextContent(/Met|Not met|[★☆]/u);
  view.rerender(header(update(update(start, 'play'), 'skip')));
  expect(Array.from(banner.querySelectorAll('.world-sr-only'), (node) => node.textContent)).toEqual(
    ['Not met', 'Met', 'Met'],
  );
  expect(banner).not.toHaveTextContent(/[○★☆]/u);
});

it('announces grid goals in the four year tiles even when an overload earns a star', () => {
  let game = start;
  for (const season of rules.seasons) {
    game = update(
      update(
        update({ ...game, plan: answer(game.selection), season: season.season }, 'play'),
        'skip',
      ),
      'next',
    );
  }
  render(<Campaign initialGame={game} />);
  expect(document.querySelectorAll('.year-tiles .world-sr-only')).toHaveLength(4);
  expect(screen.getAllByText('Not met').filter((node) => node.closest('.year-tiles'))).toHaveLength(
    4,
  );
});

it.each([
  ['OVER', false, [], 0, 0, 'Overload ahead: 1 star at most.'],
  ['EDGE', true, [], 0, 0, 'Borderline: some cars return late, at 22:00.'],
  ['EDGE', false, [], 0, 0, 'Borderline. Leave more headroom.'],
  ['SAFE', false, ['IA'], -1, 0, 'The grid will hold. Inverters keep the limit.'],
  ['SAFE', false, ['IB'], 0, -1 + 1e-10, 'The grid will hold. Inverters keep the limit.'],
  ['SAFE', false, ['IA'], -0.99, 0, 'The grid will hold.'],
  ['SAFE', false, ['IB'], -1, 0, 'The grid will hold.'],
] as const)('announces %s late=%s with %j at %s and %s', (risk, late, items, a, b, text) => {
  const selection = { ...start.selection, owned: [...items] };
  const plan = answer(selection);
  const { sites } = plan.hardDay;
  plan.hardDay = {
    ...plan.hardDay,
    risk,
    late,
    sites: { ...sites, A: { ...sites.A, readings: [a] }, B: { ...sites.B, readings: [b] } },
  };
  render(<Campaign initialGame={{ ...start, selection, plan }} />);
  expect(document.querySelector('.forecast-line')).toHaveTextContent(text);
});

it('keeps the forecast while loading, clears the line on error and announces retry', () => {
  const pending = advance(start, 'BA');
  const { Panel } = frame(pending, base, 0, vi.fn());
  const view = (game: Game) => (
    <Panel open={openFinale} game={game} end={vi.fn<() => void>()} send={vi.fn<() => void>()} />
  );
  const { rerender } = render(view(pending));
  const line = document.querySelector('.forecast-line');
  expect(line).toHaveTextContent('Updating…');
  expect(document.querySelector('.forecast-heading small')).toBeVisible();
  const error = { ...pending, error: 'retry' as const };
  rerender(view(error));
  expect(line).toBeEmptyDOMElement();
  rerender(view(advance(error, 'retry')));
  expect(line).toHaveTextContent('Updating…');
  const winter = { ...pending, season: 'WINTER' as const };
  rerender(view(winter));
  expect(document.querySelector('.forecast-heading small')).toBeNull();
  expect(frame(winter, base, 0, vi.fn()).mood.alarm).toBeUndefined();
});

it('colours signed exports on the fallback map', () => {
  const plan = answer(start.selection);
  const { sites } = plan.hardDay;
  plan.hardDay = {
    ...plan.hardDay,
    sites: { ...sites, A: { ...sites.A, readings: [-1] }, B: { ...sites.B, readings: [-1.02] } },
  };
  const { district, mood } = frame({ ...start, plan }, base, 0, vi.fn());
  const { container } = render(<DistrictMap district={district} step={0} gridLimits energyFlow />);
  expect(
    Array.from(container.querySelectorAll('g[data-tone]'), (node) =>
      node.getAttribute('data-tone'),
    ),
  ).toEqual(['normal', 'overload', 'normal']);
  expect(mood.alarm).toBe('B');
});

it.each([
  [1.03, 'EDGE', 'high'],
  [1.1, 'OVER', 'overload'],
] as const)('shows a warning and alarm only on a red map tag at %s', (value, risk, tone) => {
  const plan = answer(start.selection);
  const { sites } = plan.hardDay;
  plan.hardDay = {
    ...plan.hardDay,
    risk,
    sites: { ...sites, A: { ...sites.A, risk, peak: value, readings: [value] } },
  };
  const game = { ...start, plan };
  const { container } = render(<Campaign initialGame={game} />);
  const red = risk === 'OVER';
  const tag = container.querySelector('.district-tag[data-site=A]')!;
  expect(tag).toHaveAttribute('data-tone', tone);
  expect(!!tag.querySelector('strong .ui-icon')).toBe(red);
  expect(container.querySelector('.game-peaks .ui-icon')).toBeNull();
  expect(frame(game, base, 0, vi.fn()).mood.alarm).toBe(red ? 'A' : undefined);
  const winter = { ...game, season: 'WINTER' as const };
  expect(frame(winter, base, 0, vi.fn()).mood.alarm).toBeUndefined();
});

it('passes signed forecast tones to the WebGL cables for both blended samples', () => {
  const plan = answer(start.selection);
  const { sites } = plan.hardDay;
  plan.hardDay = {
    ...plan.hardDay,
    sites: {
      ...sites,
      A: { ...sites.A, readings: [-1, 1.03] },
      B: { ...sites.B, readings: [1.03, -1] },
    },
  };
  const { district } = frame({ ...start, plan }, base, 0, vi.fn());
  const { result } = renderHook(() =>
    WorldFeeders({
      district,
      run: base.A,
      house: undefined,
      onSelectHouse: vi.fn<() => void>(),
      step: 0,
      energyFlow: true,
      gridLimits: true,
      motion: false,
      palette: seasonalLight('AUTUMN', 0).palette,
    }),
  );
  expect(result.current.props).toMatchObject({
    tones: ['normal', 'high', 'normal'],
    transition: { next: ['high', 'normal', 'normal'] },
  });
});

it('updates a rival reminder when the player changes clock and language', async () => {
  const reminder = { when: start.season, item: 'spread', enabled: false };
  render(<Campaign initialGame={{ ...start, reminder }} />);
  const click = (name: string) => fireEvent.click(screen.getByRole('button', { name }));
  expect(screen.getByText(/Last year the rival chose “all at 22:00”/)).toBeVisible();
  click('Settings EN');
  click('12 h');
  expect(screen.getByText(/Last year the rival chose “all at 10 PM”/)).toBeVisible();
  click('Polski');
  expect(
    await screen.findByText(/W zeszłym roku rywal jesienią wybrał „wszyscy o 10 PM”/),
  ).toBeVisible();
  click('24 h');
});
