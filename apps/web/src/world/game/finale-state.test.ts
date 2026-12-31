// SPDX-FileCopyrightText: 2026 Kilovista contributors
// SPDX-License-Identifier: Apache-2.0

import { createElement } from 'react';
import { rules } from './campaign.test-support';
import { act, render, renderHook, fireEvent, screen, waitFor } from '@testing-library/react';
import { bundledWorld } from '../world-preview';
import { forecastPeaks, goal, preview, useForecast } from './finale-forecast';
import { useLiveNumbers } from '../../ui/LiveNumber';
import { DayBoard, revealed } from './FinaleDays';
import { Settings } from '../../ui/Settings';
import { useRivalLabels } from './rival-labels';
import { futureFrame } from './Finale';
import { resumeRun, useRival } from './use-rival';
import { useFinale } from './use-finale';
import { afterEach, vi, expect, it } from 'vitest';
import { i18n } from '../../i18n';
import {
  effects,
  advised,
  zeroCount,
  returnPurchases,
  target,
  guidance,
  startTrial,
  funds,
  choose,
  keyOf,
  replan,
  finish,
  reason,
} from './finale-state';
import { finishedYear, game } from './finished-year.test-support';

it('adds the grant once and locks stock without charging twice', () => {
  const start = startTrial(game);
  expect(funds(start)).toBe(148);
  const plan = choose(choose(start, 'TS'), 'spread');
  expect(funds(plan)).toBe(20);
  expect(choose(plan, 'WA')).toBe(plan);
  const automatic = choose(choose(plan, 'CA'), 'CB');
  expect(automatic.spread).toBe(false);
  expect(keyOf(automatic)).toBe('half-sync-CA-CB-TS');
  expect(funds(automatic)).toBe(22);
  for (const [i, n] of [155, 225, 207].entries()) {
    const trial = startTrial(finishedYear(i + 1));
    expect(funds(trial)).toBe(n);
    expect(choose(trial, trial.owned[0]!)).toBe(trial);
  }
});
it('keeps the basket on retry and returns only finale purchases', () => {
  const plan = choose(choose(startTrial(game), 'WA'), 'spread');
  const summary = {
    days: '.'.repeat(991) + 'Q'.repeat(9),
    safe: 991,
    stars: 3,
    owned: [],
    full: false,
    spread: true,
    forecast: [],
    causes: [],
  };
  const retry = replan(finish({ ...plan, summary }));
  expect(keyOf(retry)).toBe(keyOf(plan));
  expect(retry.summary).toEqual(summary);
  const returned = returnPurchases(retry);
  expect(returned.added).toEqual([]);
  expect(returned.owned).toEqual(plan.owned);
  expect(funds(returned)).toBe(140);
  expect(returned.spread).toBe(true);
  expect(finish({ ...retry, summary: { ...summary, safe: 900 } }).best).toBe(991);
});
it('names the overloaded site, time and fraction and handles missed departures', () => {
  const t = i18n.getFixedT('en', 'world');
  const { site, kind } = reason({ code: 'O', count: 171 });
  expect(site).toBe('SUBSTATION');
  expect(t(`future.${kind}`)).toBe('The worst overload was here, most often in the evening.');
  expect(t('future.fraction', { n: 171, total: 285 })).toBe('171 of 285 bad days');
  expect(reason({ code: 'Q', count: 1 })).toEqual({ site: undefined, kind: 'departure' });
  expect(t('future.miss', { count: 3 })).toBe('3 cars not ready');
});
it('selects Polish plural forms including teens', () => {
  const t = i18n.getFixedT('pl', 'world');
  expect(t('future.homes', { n: 4 })).toBe('4 nowe domy na osiedle');
  expect(t('future.unsafe')).toBe('Zły dzień');
  expect(t('future.fraction', { n: 2, total: 5 })).toBe('2 z 5 złych dni');
  expect([1, 2, 12, 22, 25].map((count) => t('future.days', { count }))).toEqual([
    'bezpieczny dzień',
    'bezpieczne dni',
    'bezpiecznych dni',
    'bezpieczne dni',
    'bezpiecznych dni',
  ]);
});

it('paces the first and last hundred more slowly and ends at six seconds', () => {
  expect([0, 400, 800, 3000, 5200, 5600, 5999, 6000, 6200].map(revealed)).toEqual([
    0, 50, 100, 500, 900, 950, 999, 1000, 1000,
  ]);
});
it('marks a miss until a successful change and keeps the previous tab for Block C', () => {
  const summary = {
    days: '.'.repeat(350) + 'O'.repeat(650),
    safe: 350,
    stars: 0,
    owned: [],
    full: false,
    spread: false,
    forecast: [],
    causes: [{ code: 'O' as const, count: 650 }],
  };
  const result = finish({ ...startTrial(game), tab: 'B', summary });
  const retry = replan(result);
  expect(retry.tab).toBe('SUBSTATION');
  expect(retry.last).toMatchObject({ site: 'SUBSTATION', marked: true });
  expect(choose(retry, 'TS').last).toEqual({ ...retry.last, marked: false });
  expect(choose(retry, 'full').last?.marked).toBe(false);
  expect(
    replan({ ...result, summary: { ...summary, causes: [{ code: 'K', count: 650 }] } }).tab,
  ).toBe('B');
});
afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  history.replaceState(null, '', '/');
});
it('ignores a late forecast and retries a failed day without losing the selected dot', async () => {
  const game = finishedYear(0);
  let resolveSlow!: (value: Response) => void;
  const slow = new Promise<Response>((resolve) => {
    resolveSlow = resolve;
  });
  const forecast = rules.seasons.map(({ season }) => ({
    season,
    sites: { A: 0.9, B: 0.7, BLOCK: 0.3, SUBSTATION: 1.04 },
  }));
  const summary = {
    days: 'Q'.repeat(1000),
    causes: [{ code: 'Q', count: 1000 }],
    safe: 0,
    stars: 0,
    forecast,
  };
  const day = { ...game.plan.days[0]!, carsTotal: 6, carsReady: 3 };
  const detail = vi
    .fn<typeof fetch>()
    .mockRejectedValueOnce(new Error('offline'))
    .mockResolvedValueOnce(Response.json({ ...rules.seasons[0], day }));
  const read = vi
    .fn<typeof fetch>((url) =>
      new Request(url).url.includes('/days/')
        ? detail(url)
        : Promise.resolve(Response.json(summary)),
    )
    .mockReturnValueOnce(slow);
  vi.stubGlobal('fetch', read);
  vi.stubGlobal('matchMedia', () => ({ matches: true }));
  mockCanvas();
  const base = bundledWorld.load({ nightShare: 1, timers: 'SYNCHRONISED', batteryShare: 0 });
  const hook = renderHook(() => useFinale(vi.fn()));
  const ctrl = () => hook.result.current.active!;
  act(() => hook.result.current.open(game));
  const panel = () => futureFrame(game, base, ctrl()).futurePanel;
  expect(futureFrame(game, base, ctrl()).mood.charge).toBeUndefined();
  const news = render(futureFrame(game, base, ctrl()).news);
  expect(news.container).toHaveTextContent('Fast chargers 16–20');
  const settings = render(createElement(Settings));
  fireEvent.click(screen.getByRole('button', { name: 'Settings EN' }));
  fireEvent.click(screen.getByRole('button', { name: '12 h' }));
  expect(news.container).toHaveTextContent('Fast chargers 4\u2060–\u20608 PM');
  fireEvent.click(screen.getByRole('button', { name: '24 h' }));
  settings.unmount();
  news.unmount();
  const view = render(panel());
  fireEvent.click(screen.getByRole('button', { name: /Insulation/ }));
  await waitFor(() => expect(ctrl().trial.summary?.safe).toBe(0));
  await act(async () => {
    resolveSlow(Response.json({ ...summary, safe: 900 }));
  });
  expect(ctrl().trial.summary?.safe).toBe(0);
  expect(read.mock.calls[0]?.[1]?.signal?.aborted).toBe(true);
  view.rerender(panel());
  fireEvent.click(screen.getByRole('button', { name: 'Play 1,000 days' }));
  view.rerender(panel());
  expect(screen.getByText('Cars were not charged in time.')).toBeVisible();
  const board = screen.getByRole('button', { name: /Day 1 ·/ });
  fireEvent.keyDown(board, { key: 'ArrowRight' });
  fireEvent.click(board);
  await waitFor(() => expect(ctrl().trial.error).toBe('retry'));
  view.rerender(panel());
  fireEvent.click(screen.getByRole('button', { name: /Retry/ }));
  await waitFor(() => expect(ctrl().trial.detail?.day).toEqual(day));
  view.rerender(panel());
  expect(screen.getByText('3 cars not ready')).toBeVisible();
  expect(view.container.querySelector('.day-reason')).toBeNull();
  const current = ctrl();
  const trial = current.trial;
  const reason = { key: 'battery-limit', site: 'SUBSTATION', step: 30 } as const;
  const charge = { A: Array<number>(96).fill(0) };
  charge.A[trial.step] = 45;
  const loaded = { ...trial.detail!, reason, day: { ...day, charge } };
  const replay = futureFrame(game, base, {
    ...current,
    trial: { ...trial, detail: loaded },
  });
  expect(replay.mood.charge).toBe(loaded.day.charge);
  const tags = render(replay.tags);
  expect(tags.getByRole('img', { name: 'battery, charge 45%' })).toBeInTheDocument();
  tags.unmount();
  view.rerender(replay.futurePanel);
  expect(view.container.querySelector('.day-reason')).toHaveTextContent(
    'The battery at the substation was too weak for the peak at 19:30.',
  );
  view.rerender(panel());
  fireEvent.change(screen.getByRole('slider'), { target: { value: '39' } });
  expect(ctrl().trial.step).toBe(39);
  expect(detail.mock.calls[1]![0]).toContain('/half-sync-WA/days/5');
  fireEvent.click(screen.getByRole('button', { name: 'Back to all days' }));
  await waitFor(() => expect(ctrl().trial.phase).toBe('result'));
  view.rerender(panel());
  expect(screen.getByRole('button', { name: /Day 5 ·/ })).toHaveFocus();
  expect(detail).toHaveBeenCalledTimes(2);
});

function mockCanvas() {
  const draw = vi.fn<() => void>();
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue({
    setTransform: draw,
    clearRect: draw,
    beginPath: draw,
    arc: draw,
    fill: draw,
    stroke: draw,
  } as unknown as CanvasRenderingContext2D);
}
it('announces navigation and previews a held touch without opening the day', () => {
  mockCanvas();
  const inspect = vi.fn<(day: number) => void>();
  const view = render(createElement(DayBoard, { days: '.'.repeat(1000), inspect }));
  const board = screen.getByRole('button', { name: /Day 1 ·/ });
  expect(board).toHaveAccessibleDescription(/arrow keys.*Enter/);
  fireEvent.keyDown(board, { key: 'ArrowRight' });
  expect(board).toHaveAccessibleName(/Day 5 ·/);
  fireEvent.click(board, { detail: 0 });
  expect(inspect).toHaveBeenCalledWith(5);
  inspect.mockClear();
  const now = vi.spyOn(performance, 'now').mockReturnValue(0);
  vi.spyOn(board, 'getBoundingClientRect').mockReturnValue(new DOMRect(0, 0, 520, 270));
  board.setPointerCapture = vi.fn<(id: number) => void>();
  const touch = { pointerType: 'touch', buttons: 1, clientX: 275, clientY: 35 };
  fireEvent.pointerDown(board, touch);
  now.mockReturnValue(600);
  fireEvent.pointerUp(board, touch);
  fireEvent.click(board, { detail: 1 });
  fireEvent.pointerLeave(board, { ...touch, buttons: 0 });
  expect(board).toHaveAccessibleName(/Winter · Day 2/);
  expect(view.container.querySelector('.future-hint')).toHaveTextContent(/Day 2/);
  expect(view.container.querySelector('.future-lens')).toBeNull();
  expect(inspect).not.toHaveBeenCalled();
  fireEvent.pointerDown(board, touch);
  fireEvent.pointerUp(board, touch);
  expect(inspect).toHaveBeenCalledExactlyOnceWith(2);
});

it('fills in order, skips and magnifies a drag through winter cells', async () => {
  mockCanvas();
  const summary = {
    days: '.'.repeat(991) + 'O'.repeat(9),
    safe: 991,
    stars: 3,
    causes: [{ code: 'O', count: 9 }],
    forecast: [],
  };
  vi.stubGlobal('fetch', vi.fn<typeof fetch>().mockResolvedValue(Response.json(summary)));
  vi.stubGlobal('matchMedia', () => ({ matches: false }));
  const hook = renderHook(() => useFinale(vi.fn()));
  const ctrl = () => hook.result.current.active!;
  act(() => hook.result.current.open(game));
  await waitFor(() => expect(ctrl().trial.summary).toBeDefined());
  act(() => ctrl().run());
  const base = bundledWorld.load({ nightShare: 1, timers: 'SYNCHRONISED', batteryShare: 0 });
  const panel = () => futureFrame(game, base, ctrl()).futurePanel;
  const view = render(panel());
  await waitFor(() => expect(screen.getByText(/Day [1-9]\d* \/ 1000/)).toBeVisible());
  fireEvent.click(screen.getByRole('button', { name: 'Skip' }));
  view.rerender(panel());
  expect(screen.getByRole('button', { name: 'Play the year again' })).toBeVisible();
  const board = screen.getByRole('button', { name: /Day 1 ·/ });
  vi.spyOn(board, 'getBoundingClientRect').mockReturnValue(new DOMRect(0, 0, 520, 270));
  board.setPointerCapture = vi.fn<(id: number) => void>();
  const touch = { pointerType: 'touch', buttons: 1, clientX: 275, clientY: 35 };
  fireEvent.pointerDown(board, touch);
  expect(board).toHaveAccessibleName(/Winter · Day 2/);
  expect(view.container.querySelectorAll('.future-lens span')).toHaveLength(15);
  fireEvent.pointerMove(board, { ...touch, clientX: 285 });
  expect(board).toHaveAccessibleName(/Winter · Day 6/);
  fireEvent.pointerUp(board, { ...touch, clientX: 285 });
  expect(ctrl().trial.number).toBe(6);
});

it('combines B night and solar and rejects an exact split', () => {
  const causes: Parameters<typeof target>[0]['causes'] = [
    { code: 'O', count: 40 },
    { code: 'F', count: 35 },
    { code: 'E', count: 25 },
  ];
  expect(target({ safe: 900, causes })).toEqual({
    site: 'B',
    count: 60,
    total: 100,
    kind: 'night',
  });
  expect(target({ safe: 880, causes: [...causes, { code: 'O', count: 20 }] })).toBeUndefined();
});
it('compares safe days after removing each of five purchases from the night plan', async () => {
  const summary = {
    days: '.'.repeat(872) + 'N'.repeat(128),
    stars: 1,
    safe: 872,
    forecast: [],
    causes: [],
    owned: [],
    full: true,
    spread: false,
  };
  const result = finish({
    ...startTrial(finishedYear(2)),
    added: ['TA', 'IA', 'CA', 'IB', 'BS'],
    full: true,
    summary,
  });
  const rows = await effects(result, async (key) => {
    expect(key).toMatch(/^full-sync-.*CB-BA-BB-.*TB/);
    const codes = key.split('-');
    return { ...summary, safe: !codes.includes('CA') ? 140 : !codes.includes('BS') ? 820 : 872 };
  });
  expect(rows.map((row) => row.delta)).toEqual([732, 52, 0, 0, 0]);
  expect((await effects(result, async () => ({ ...summary, safe: 874 })))[0]?.delta).toBe(-2);
  expect(
    await effects(result, async () => {
      throw new Error('offline');
    }),
  ).toEqual(result.added.map((code) => ({ code })));
});
it('limits comparisons to three during playback and uses the cached plan on restore', async () => {
  const summary = {
    days: '.'.repeat(872) + 'N'.repeat(128),
    stars: 1,
    safe: 872,
    forecast: [],
    causes: [{ code: 'N', count: 128 }],
  };
  let running = 0,
    peak = 0;
  const fetchPlan = vi.fn<typeof fetch>(async () => {
    running++;
    peak = Math.max(peak, running);
    await new Promise((resolve) => setTimeout(resolve, 10));
    running--;
    return Response.json(summary);
  });
  vi.stubGlobal('fetch', fetchPlan);
  vi.stubGlobal('matchMedia', () => ({ matches: false }));
  const hook = renderHook(() => useFinale(vi.fn()));
  const ctrl = () => hook.result.current.active!;
  act(() => hook.result.current.open(finishedYear(2)));
  await waitFor(() => expect(ctrl().trial.summary).toBeDefined());
  for (const key of ['CA', 'BS', 'TA', 'IA', 'IB', 'full'] as const) {
    act(() => ctrl().change(key));
  }
  await waitFor(() => expect(ctrl().trial.summary).toBeDefined());
  act(() => ctrl().run());
  await waitFor(() => expect(ctrl().trial.effects).toHaveLength(5));
  expect(ctrl().trial.phase).toBe('play');
  expect(peak).toBe(3);
  act(() => ctrl().complete());
  history.back();
  await waitFor(() => expect(ctrl().trial.phase).toBe('plan'));
  expect(ctrl().trial.added).toHaveLength(5);
  expect(funds(ctrl().trial)).toBe(15);
  await waitFor(() => expect(ctrl().trial.summary).toBeDefined());
  const calls = fetchPlan.mock.calls.length;
  expect(ctrl().trial.summary?.safe).toBe(872);
  await waitFor(() => expect(ctrl().trial.summary).toBeDefined());
  act(() => ctrl().run());
  await waitFor(() => expect(ctrl().trial.effects).toHaveLength(5));
  expect(fetchPlan).toHaveBeenCalledTimes(calls);
});

it('counts only confirmed zero effects in the folded upgrade list', () => {
  expect(zeroCount(undefined)).toBe(0);
  const others = [{ code: 'CA', delta: 732 }, { code: 'BS', delta: -2 }, { code: 'WA' }] as const;
  expect(zeroCount([...others])).toBe(0);
  expect(
    zeroCount([
      ...others,
      { code: 'TA', delta: 0 },
      { code: 'IA', delta: 0 },
      { code: 'IB', delta: 0 },
    ]),
  ).toBe(3);
});

function readings(A: number, SUBSTATION: number, B = 0.8) {
  return [{ season: 'AUTUMN' as const, sites: { A, B, BLOCK: 0.5, SUBSTATION } }];
}
it('prioritises new overloads, then the current peak, then the largest remaining change', () => {
  const { whole } = renderHook(useLiveNumbers).result.current;
  const base = forecastPeaks(readings(0.9, 1.42), whole);
  expect(preview(base, forecastPeaks(readings(1, 1.18), whole))?.site).toBe('A');
  expect(preview(base, forecastPeaks(readings(0.5, 1.18), whole))).toMatchObject({
    site: 'SUBSTATION',
    from: '142',
    to: '118%',
  });
  expect(preview(base, forecastPeaks(readings(0.8, 1.42, 0.6), whole))?.site).toBe('B');
  expect(preview(base, forecastPeaks(readings(0.904, 1.421), whole))).toBeUndefined();
});
it('counts places strictly below the goal and previews the rounded worst season', () => {
  const { whole } = renderHook(useLiveNumbers).result.current;
  const base = forecastPeaks(readings(0.999, 1), whole);
  expect(goal(base).count).toBe(3);
  expect(base[0]?.text).toBe('<100%');
  const after = forecastPeaks(
    [...readings(0.8, 0.84), { season: 'WINTER', sites: readings(0.91, 0.945)[0]!.sites }],
    whole,
  );
  expect(goal(after).count).toBe(4);
  expect(after[3]).toMatchObject({ season: 'WINTER', text: '95%' });
  expect(preview(base, after)?.to).toBe(after[3]?.text);
});
it('accepts a click while previews load and drops an older setting preview', async () => {
  let release!: (response: Response) => void;
  const delayed = new Promise<Response>((resolve) => {
    release = resolve;
  });
  const response = (value: number) => Response.json(readings(0.9, value));
  const read = vi.fn<typeof fetch>(async (url) => {
    const { pathname, search } = new URL(new Request(url).url);
    if (!pathname.endsWith('/forecast')) {
      return Response.json({ forecast: readings(0.9, 1.04) });
    }
    expect(search).toBe('');
    if (pathname.endsWith('/full-sync/forecast')) {
      return delayed;
    }
    return response(pathname.endsWith('/full-sync-WA/forecast') ? 0.98 : 1.04);
  });
  vi.stubGlobal('fetch', read);
  const hook = renderHook(() => useFinale(vi.fn()));
  act(() => hook.result.current.open(game));
  await waitFor(() => expect(hook.result.current.active?.trial.summary).toBeDefined());
  const view = renderHook(() => useForecast(hook.result.current.active!));
  act(() => hook.result.current.active!.change('WA'));
  await waitFor(() => expect(hook.result.current.active?.trial.summary).toBeDefined());
  view.rerender();
  await waitFor(() => expect(view.result.current.change('full')?.to).toBe('98%'));
  const stale = read.mock.calls.find(([url]) =>
    new Request(url).url.endsWith('/full-sync/forecast'),
  );
  expect(stale?.[1]?.signal?.aborted).toBe(true);
  expect(read.mock.calls.filter(([url]) => new Request(url).url.includes('?seed='))).toHaveLength(
    2,
  );
  await act(async () => release(response(1.33)));
  expect(view.result.current.change('full')?.to).toBe('98%');
  expect(view.result.current.better?.choice).toBe('full');
});
it('shows a setting improvement, a costly preview and missing station upgrades', async () => {
  const answerFor = (url: string) => {
    const station = url.includes('TS-WA') ? 0.83 : url.includes('full-sync-WA') ? 0.94 : 1.04;
    if (url.endsWith('/forecast')) {
      return Response.json(readings(0.9, station));
    }
    return Response.json({
      forecast: readings(0.9, station),
      days: 'N'.repeat(1000),
      safe: 0,
      stars: 0,
      causes: [{ code: 'N', count: 1000 }],
    });
  };
  vi.stubGlobal(
    'fetch',
    vi.fn<typeof fetch>(async (url) => answerFor(new URL(new Request(url).url).pathname)),
  );
  vi.stubGlobal('matchMedia', () => ({ matches: true }));
  mockCanvas();
  const base = bundledWorld.load({ nightShare: 1, timers: 'SYNCHRONISED', batteryShare: 0 });
  const hook = renderHook(() => useFinale(vi.fn()));
  const ctrl = () => hook.result.current.active!;
  act(() => hook.result.current.open(game));
  act(() => ctrl().change('WA'));
  act(() => ctrl().selectTab('SUBSTATION'));
  await waitFor(() => expect(ctrl().trial.summary).toBeDefined());
  const panel = () => futureFrame(game, base, ctrl()).futurePanel;
  const view = render(panel());
  expect(screen.getByText('Substation at 104%: a star is unlikely')).toBeVisible();
  expect(await screen.findByText('Substation 104 → 83%')).toBeVisible();
  expect(view.container.querySelector('.game-controls summary')).toHaveTextContent(
    '100% · Substation 104 → 94%',
  );
  expect(screen.getByRole('button', { name: /Bigger substation/ })).toBeDisabled();
  expect(screen.getByRole('button', { name: /Community battery/ })).toHaveTextContent(
    'Forecast unchanged',
  );
  fireEvent.click(screen.getByRole('button', { name: 'Play 1,000 days' }));
  view.rerender(panel());
  expect(screen.getByText(/Check Bigger substation, Insulation/)).toBeVisible();
  expect(guidance({ ...ctrl().trial, added: ['WA', 'WB'] })).toMatchObject({
    missing: ['TS'],
    refund: true,
  });
  const plan = replan({ ...ctrl().trial, added: ['WA', 'WB'] });
  expect(guidance(plan)?.refund).toBe(true);
  const returned = returnPurchases(plan);
  expect(guidance(returned)?.refund).toBe(false);
  expect(guidance(choose(returned, 'TS'))?.missing).toEqual(['WA', 'WB']);
  expect(guidance({ ...plan, added: ['WA', 'WB', 'TS'] })?.missing).toEqual([]);
});

it('compares day codes, orders chips and marks an affordable retry without buying it', async () => {
  const { dot, chips, advised } = await import('./finale-state');
  expect(['..', 'Q.', '.Q', 'AQ'].map((pair) => dot(pair[0]!, pair[1]!))).toEqual([
    'both',
    'rivalOnly',
    'youOnly',
    'missed',
  ]);
  const changes = ['WB', 'IA', 'night', 'spread', 'TA'].map((item) => ({
    item,
    enabled: true,
    when: 'FINALE',
  }));
  const result = { changes } as import('../../api/client').RivalAnswer;
  expect(chips(result)).toEqual({ visible: changes.slice(0, 3), more: 2 });
  const trial = choose(startTrial(game), 'WA');
  const plan = advised(
    {
      ...trial,
      phase: 'result',
      summary: {
        days: '',
        causes: [],
        safe: 810,
        stars: 0,
        forecast: [],
        owned: [],
        full: false,
        spread: false,
      },
    },
    result,
  );
  expect(plan.tab).toBe('B');
  expect(plan.marks).toContain('WB');
  const edited = choose(plan, 'WB');
  expect(edited.marks).not.toContain('WB');
  expect(choose(edited, 'WB').marks).toEqual(plan.marks);
  expect(choose(edited, 'WA').marks).toContain('WA');
  expect(plan.added).toEqual(['WA']);
  expect(funds(plan)).toBe(funds(trial));
  expect(i18n.t('world:rival.together', { count: 3, lng: 'pl' })).toBe('3 zmiany działają razem.');
  expect(i18n.t('world:rival.together', { count: 12, lng: 'pl' })).toBe('12 zmian działa razem.');
});

function rivalFrame(eventId: number, round?: number) {
  const data: import('../../api/client').ProgressEvent = {
    kind: round ? 'snapshot' : 'reset',
    eventId,
    runId: 'abc',
    status: round ? 'running' : 'queued',
    terminal: false,
    resetReason: round ? null : 'SERVER_RESTARTED',
    progress: round
      ? {
          completedUnits: 1,
          totalUnits: 2,
          parameters: { round, plansStart: 10, plansLeft: 5, bestSafe: 60, bestDays: 64 },
        }
      : null,
  };
  return `id: abc:${eventId}\nevent: ${data.kind}\ndata: ${JSON.stringify(data)}\n\n`;
}

it('resumes with the same key, ignores old rounds and cancels on Back', async () => {
  const keys: string[] = [];
  const cancelled: string[] = [];
  const transport = vi.fn<typeof fetch>(async (url, init) => {
    if (init?.method === 'POST' && new Request(url).url.endsWith('/cancel')) {
      cancelled.push(new Request(url).url);
      return Response.json({});
    }
    if (init?.method === 'POST') {
      keys.push(new Headers(init.headers).get('Idempotency-Key')!);
      return Response.json({ id: 'abc' });
    }
    if (new Request(url).url.endsWith('/progress')) {
      const stream = new ReadableStream({
        start(controller) {
          controller.enqueue(new TextEncoder().encode(rivalFrame(1, 2) + rivalFrame(2, 1)));
          init?.signal?.addEventListener('abort', () => controller.close());
        },
      });
      return new Response(stream);
    }
    return Response.json({ id: 'abc', round: 1, done: 0 });
  });
  vi.stubGlobal('fetch', transport);
  history.replaceState({ stage: 'result', depth: 1 }, '');
  const hook = renderHook(useRival);
  const year = finishedYear(1);
  act(() => hook.result.current.challenge(year, startTrial(year)));
  await waitFor(() => expect(hook.result.current.state?.round).toBe(2));
  hook.unmount();
  const resumed = renderHook(useRival);
  act(() => resumed.result.current.resume(resumeRun()!));
  await waitFor(() => expect(resumed.result.current.state?.round).toBe(2));
  expect(keys).toEqual([keys[0], keys[0]]);
  expect(cancelled).toEqual([]);
  history.back();
  await waitFor(() => expect(resumed.result.current.playing).toBe(false));
  expect(cancelled[0]).toMatch(/rivals\/abc\/cancel$/);
});

it('resumes after a reset even when the new cursor and round are lower', async () => {
  const cursors: (string | null)[] = [];
  const transport = vi.fn<typeof fetch>(async (url, init) => {
    if (init?.method === 'POST') {
      return Response.json({ id: 'abc' });
    }
    if (!new Request(url).url.endsWith('/progress')) {
      return Response.json({ id: 'abc', status: 'queued', round: 1, done: 0 });
    }
    cursors.push(new Headers(init?.headers).get('Last-Event-ID'));
    if (cursors.length < 3) {
      return new Response(cursors.length === 1 ? rivalFrame(10, 3) : rivalFrame(1));
    }
    return new Response(
      new ReadableStream({
        start(controller) {
          controller.enqueue(new TextEncoder().encode(rivalFrame(2, 1)));
          init?.signal?.addEventListener('abort', () => controller.close());
        },
      }),
    );
  });
  vi.stubGlobal('fetch', transport);
  const hook = renderHook(useRival);
  const year = finishedYear(1);
  act(() => hook.result.current.resume({ key: 'reset', game: year, trial: startTrial(year) }));
  await waitFor(() => expect(cursors).toEqual([null, 'abc:10', 'abc:1']));
  expect(hook.result.current.state).toMatchObject({ status: 'running', round: 1, done: 1 });
  hook.unmount();
});

it('focuses one comparison board and opens the player basket on the suggested card', async () => {
  mockCanvas();
  vi.stubGlobal('matchMedia', () => ({ matches: true }));
  const days = '.'.repeat(960) + 'F'.repeat(40);
  const summary = { days, safe: 960, stars: 2, causes: [{ code: 'F', count: 40 }], forecast: [] };
  const result = {
    stage: 'FINALE',
    playerWins: false,
    dominant: true,
    playerDays: days,
    rivalDays: '.'.repeat(990) + 'F'.repeat(10),
    player: { safe: 960, stars: 14 },
    score: { safe: 990, stars: 15 },
    changes: [{ item: 'WB', enabled: true, when: 'FINALE' }],
    reason: { cause: 'B night peak', season: 'WINTER', causeDays: 8 },
  };
  const transport = vi.fn<typeof fetch>(async (url) => {
    const path = new Request(url).url;
    if (path.endsWith('/availability')) {
      return Response.json({ available: true });
    }
    if (path.endsWith('/rivals')) {
      return Response.json({ id: 'run' });
    }
    if (path.endsWith('/run')) {
      return Response.json({ answer: result, plansStart: 11022, plansLeft: 1 });
    }
    return Response.json(summary);
  });
  vi.stubGlobal('fetch', transport);
  const base = bundledWorld.load({ nightShare: 1, timers: 'SYNCHRONISED', batteryShare: 0 });
  const hook = renderHook(() => useFinale(vi.fn()));
  const ctrl = () => hook.result.current.active!;
  act(() => hook.result.current.open(finishedYear(1)));
  act(() => ctrl().change('WA'));
  await waitFor(() => expect(ctrl().trial.summary).toBeDefined());
  act(() => ctrl().run());
  const panel = () => futureFrame(game, base, ctrl()).futurePanel;
  const view = render(panel());
  const challenge = screen.getByRole('button', { name: 'Challenge the rival' });
  await waitFor(() => expect(challenge).toBeEnabled());
  fireEvent.click(challenge);
  view.rerender(panel());
  expect(screen.getByText('The rival is playing')).toBeVisible();
  await waitFor(() => expect(ctrl().rival.state?.answer).toBeTruthy(), { timeout: 4500 });
  view.rerender(panel());
  expect(screen.getByText('Insulating Estate B saves 8 winter nights.')).toBeVisible();
  expect(screen.getByRole('heading', { name: /The rival won/ })).toHaveFocus();
  expect(view.container.querySelectorAll('canvas')).toHaveLength(1);
  const current = ctrl();
  const state = current.rival.state!;
  const answer = state.answer!;
  const remember = vi.fn<typeof current.remember>();
  const compare = (patch: Partial<typeof answer>) => {
    const rival = { ...current.rival, state: { ...state, answer: { ...answer, ...patch } } };
    view.rerender(futureFrame(game, base, { ...current, rival, remember }).futurePanel);
    expect(screen.getByRole('button', { name: i18n.t('world:rival.back') })).toBeVisible();
  };
  compare({ player: { safe: 985, stars: 15 }, score: { safe: 995, stars: 15 } });
  expect(screen.getByText('It has more safe days.')).toBeVisible();
  compare({
    player: { safe: 985, stars: 15 },
    score: { safe: 987, stars: 15 },
    best: { safe: 995, stars: 15 },
  });
  expect(view.container.querySelector('[data-state=no]')).toHaveTextContent('Safe days');
  for (const gap of [0, 4]) {
    compare({ playerWins: true, best: { safe: 960 + gap, stars: 14 }, changes: [] });
    expect(
      screen.getByText(gap ? 'Up to 5 days apart is a tie.' : 'The same result.'),
    ).toBeVisible();
    expect(view.container.querySelectorAll('[data-state=ok]')).toHaveLength(1);
    expect(view.container.querySelectorAll('[data-state=plain]')).toHaveLength(1);
    expect(screen.getByRole('heading', { name: 'You match the rival!' })).toHaveFocus();
  }
  compare({
    stage: 'YEAR',
    score: { safe: 956, stars: 15 },
    changes: [{ when: 'WINTER', item: 'BA', enabled: true }],
  });
  expect(screen.getByText('It has more stars.')).toBeVisible();
  expect(screen.getByText(/by winter the rival already had “community battery A”/)).toBeVisible();
  expect(view.container.querySelectorAll('[data-state=no]')).toHaveLength(1);
  expect(view.container.querySelector('[data-state=plain]')).toHaveTextContent('Safe days');
  for (const language of ['en', 'pl'] as const) {
    await act(async () => {
      await i18n.changeLanguage(language);
    });
    const t = i18n.getFixedT(language, 'world');
    for (const [item, suffix] of [
      ['CA', ' A'],
      ['BA', ' A'],
      ['BS', ''],
      ['TA', ' A'],
      ['IA', ' A'],
    ] as const) {
      compare({ stage: 'YEAR', changes: [{ when: 'WINTER', item, enabled: true }] });
      const name = t(`game.${item[0] as 'B' | 'T' | 'C' | 'I'}`).toLowerCase() + suffix;
      expect(view.container.querySelector('.outcome-hint')).toHaveTextContent(
        language === 'pl'
          ? 'rywal już zimą miał opcję „' + name + '”.'
          : 'by winter the rival already had “' + name + '”.',
      );
    }
    fireEvent.click(screen.getByRole('button', { name: t('outcome.replay') }));
    expect(remember).toHaveBeenLastCalledWith({
      when: 'WINTER',
      item: 'IA',
      enabled: true,
    });
    const labels = renderHook(useRivalLabels);
    expect(labels.result.current.earlier({ when: 'WINTER', item: 'IA', enabled: true }, true)).toBe(
      language === 'pl'
        ? 'W zeszłym roku rywal już zimą miał opcję „inteligentne falowniki A”.'
        : 'Last year the rival already had “smart inverters A” by winter.',
    );
    compare({ changes: [{ when: 'FINALE', item: 'IA', enabled: true }] });
    expect(view.container.querySelector('.outcome-hint')).toHaveTextContent(
      language === 'pl' ? 'Inteligentne falowniki A ratują' : 'Smart inverters A save',
    );
  }
  await act(async () => {
    await i18n.changeLanguage('en');
  });
  view.rerender(panel());
  fireEvent.click(screen.getByRole('button', { name: 'Try this change' }));
  await waitFor(() => expect(ctrl().trial.phase).toBe('plan'));
  view.rerender(panel());
  expect(ctrl().trial.added).toEqual(['WA']);
  expect(ctrl().trial.tab).toBe('B');
  expect(view.container.querySelector('button[data-advice=true]')).toHaveAttribute(
    'aria-pressed',
    'false',
  );
});

it('advances continuously across round boundaries and localizes the field', async () => {
  const { raceProgress } = await import('./finale-state');
  const steps = [
    [1, 0, 28],
    [1, 14, 28],
    [1, 28, 28],
    [2, 0, 48],
    [2, 48, 48],
    [3, 34, 34],
  ] as const;
  expect(steps.map(([round, done, total]) => raceProgress({ round, done, total }))).toEqual([
    0,
    1 / 6,
    1 / 3,
    1 / 3,
    2 / 3,
    1,
  ]);
  const pl = { lng: 'pl' };
  expect(i18n.t('world:rival.plans', { ...pl, count: 11022, n: '11 022' })).toBe('11 022 plany');
  expect(
    [1, 3, 12, 64].map((count) => i18n.t('world:rival.dayAdj.SUMMER', { ...pl, count })),
  ).toEqual(['letni', 'letnie', 'letnich', 'letnie']);
  expect(
    i18n.t('world:rival.nights', { ...pl, count: 64, item: 'Magazyn', season: 'zimowe' }),
  ).toBe('Magazyn ratuje 64 zimowe noce.');
});

it('saves an interrupted animation once when Forward reaches its result', async () => {
  localStorage.removeItem('kilovista.years');
  const write = vi.spyOn(Storage.prototype, 'setItem');
  vi.stubGlobal('matchMedia', () => ({ matches: false }));
  vi.stubGlobal('fetch', () =>
    Promise.resolve(
      Response.json({
        safe: 900,
        days: '.'.repeat(900) + 'A'.repeat(100),
        stars: 1,
        causes: [],
        forecast: [],
      }),
    ),
  );
  const hook = renderHook(() => useFinale(vi.fn()));
  const ctrl = () => hook.result.current.active!;
  act(() => hook.result.current.open(finishedYear(2)));
  await waitFor(() => expect(ctrl().trial.summary).toBeDefined());
  act(() => ctrl().run());
  history.back();
  await waitFor(() => expect(ctrl().trial.phase).toBe('plan'));
  history.forward();
  await waitFor(() => expect(ctrl().trial.stored).toBe(true));
  history.back();
  await waitFor(() => expect(ctrl().trial.stored).toBeUndefined());
  history.forward();
  await waitFor(() => expect(ctrl().trial.stored).toBe(true));
  expect(write.mock.calls.filter(([key]) => key === 'kilovista.years')).toHaveLength(1);
});
it('does not mark a forced timer change after coordination', () => {
  const plan = {
    ...startTrial(game),
    budget: 300,
    owned: [],
    spread: true,
    added: [],
    phase: 'result' as const,
    summary: {
      days: '',
      causes: [],
      safe: 810,
      stars: 0,
      forecast: [],
      owned: [],
      full: false,
      spread: true,
    },
  };
  const marked = advised(plan, {
    dominant: false,
    changes: ['CA', 'CB'].map((item) => ({ item, enabled: true, when: 'FINALE' })),
  });
  expect(choose(choose(marked, 'CA'), 'CB').marks).toEqual([]);
});

it.each([
  ['F', 1],
  ['.', 0],
])('points to a red dot only when a day failed, last day %s', (last, count) => {
  mockCanvas();
  render(createElement(DayBoard, { days: '.'.repeat(999) + last }));
  expect(screen.queryAllByText('Click a red dot to see that day')).toHaveLength(count);
});

it.each([800, 850, 950, 980])('announces the finale and selects the primary at %i', (safe) => {
  mockCanvas();
  vi.stubGlobal('fetch', async () => Response.json({ available: false }));
  const hook = renderHook(() => useFinale(vi.fn()));
  const stars = [850, 950, 980].filter((n) => safe >= n).length;
  const summary = {
    safe,
    stars,
    days: '.'.repeat(safe) + 'F'.repeat(1000 - safe),
    causes: [{ code: 'F' as const, count: 1000 - safe }],
    forecast: [],
    owned: [],
    spread: false,
    full: false,
  };
  act(() => hook.result.current.start(finish({ ...startTrial(game), summary })));
  const base = bundledWorld.load({ nightShare: 1, timers: 'SYNCHRONISED', batteryShare: 0 });
  const end = vi.fn<() => void>();
  const frame = futureFrame(game, base, { ...hook.result.current.active!, end });
  const bar = render(frame.header);
  fireEvent.click(screen.getByRole('link', { name: /Kilovista/ }));
  expect(end).toHaveBeenCalledOnce();
  bar.unmount();
  const { container } = render(frame.futurePanel);
  const title = stars ? 'You did it!' : 'Not this time';
  expect(screen.getByRole('heading', { name: title + ', ' + stars + ' of 3 stars' })).toHaveFocus();
  expect(frame.mood.alarm).toBe(stars ? undefined : 'B');
  expect(container.querySelector('.game-entry')).toHaveTextContent(
    stars === 3 ? 'Play the year again' : 'Change purchases',
  );
  expect(container.querySelectorAll('.outcome-hint')).toHaveLength(stars === 3 ? 0 : 1);
  expect(container.querySelector('.outcome-row')?.getAttribute('data-state')).toBe(
    stars === 3 ? undefined : stars ? 'plain' : 'no',
  );
});

it('reports a failed challenge and clears the note on a new challenge and cancel', async () => {
  const game = finishedYear(0);
  mockCanvas();
  vi.stubGlobal('matchMedia', () => ({ matches: true }));
  const summary = {
    safe: 0,
    stars: 0,
    days: 'Q'.repeat(1000),
    causes: [{ code: 'Q', count: 1000 }],
    forecast: [],
  };
  let pending = false;
  vi.stubGlobal('fetch', async (url: string) => {
    if (url.endsWith('/rivals')) {
      return Response.json({ id: 'failed' });
    }
    if (url.endsWith('/failed')) {
      if (pending) {
        return new Promise<Response>(() => {});
      }
      return Response.json({ failure: 'fixture' });
    }
    return Response.json(summary);
  });
  const hook = renderHook(() => useFinale(vi.fn()));
  const ctrl = () => hook.result.current.active!;
  act(() => hook.result.current.open(game));
  await waitFor(() => expect(ctrl().trial.summary).toBeDefined());
  act(() => ctrl().run());
  act(() => ctrl().challenge(game));
  await waitFor(() => expect(ctrl().rival.playing).toBe(false));
  const base = bundledWorld.load({ nightShare: 1, timers: 'SYNCHRONISED', batteryShare: 0 });
  const panel = () => futureFrame(game, base, ctrl()).futurePanel;
  const view = render(panel());
  expect(screen.getByText(/The rival did not finish/)).toBeVisible();
  pending = true;
  act(() => ctrl().challenge(game));
  view.rerender(panel());
  fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
  await waitFor(() => expect(ctrl().rival.playing).toBe(false));
  view.rerender(panel());
  expect(screen.queryByText(/The rival did not finish/)).toBeNull();
});
