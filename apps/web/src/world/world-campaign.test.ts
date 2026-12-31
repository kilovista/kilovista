// SPDX-FileCopyrightText: 2026 Kilovista contributors
// SPDX-License-Identifier: Apache-2.0

import { act, renderHook, waitFor, render, fireEvent, screen } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { hardDay } from './game/campaign.test-support';
import { useGame } from './game/use-game';
import { bundledWorld } from './world-preview';
import { ApiError } from '../api/client';
import { failure } from './world-campaign';

afterEach(() => {
  vi.unstubAllGlobals();
});

it('recognizes invalid plans', () => {
  expect(failure(new ApiError(400, { code: 'campaign-plan-invalid' }))).toBe('invalid');
});

it('ignores late responses, reuses plans and retries without losing purchases', async () => {
  const rules = {
    seasons: [{ season: 'AUTUMN', income: 88, start: '2026-11-07T12:00+01:00' }],
    prices: { BA: 30 },
    stepMinutes: 15,
    nightShares: [0.5, 1],
  };
  const day = { sites: { A: [0], B: [0], BLOCK: [0], SUBSTATION: [0] } };
  const plan = {
    hardDay,
    season: 'AUTUMN',
    owned: [],
    full: false,
    spread: false,
    days: [day, day],
  };
  let resolve!: (value: Response) => void;
  const late = new Promise<Response>((done) => {
    resolve = done;
  });
  const bought = { ...plan, owned: ['BA'] };
  const transport = vi
    .fn<typeof fetch>()
    .mockResolvedValueOnce(Response.json(rules))
    .mockResolvedValueOnce(Response.json(plan))
    .mockReturnValueOnce(late)
    .mockResolvedValueOnce(Response.json({ ...bought, full: true }))
    .mockRejectedValueOnce(new Error())
    .mockResolvedValueOnce(Response.json({ ...plan, full: true }));
  vi.stubGlobal('fetch', transport);
  const base = bundledWorld.load({ nightShare: 1, timers: 'SYNCHRONISED', batteryShare: 0 });
  const { result } = renderHook(() => useGame(base, 0));
  await act(() => result.current.autumn());
  const game = () => result.current.active!.game;
  const send = result.current.send;
  act(() => send('BA'));
  expect(game().selection.owned).toEqual(['BA']);
  act(() => send('full'));
  await waitFor(() => expect(game().plan.full).toBe(true));
  await act(async () => {
    resolve(Response.json(bought));
    await late;
  });
  expect(game().plan.full).toBe(true);
  expect(transport.mock.calls[2]?.[1]?.signal?.aborted).toBe(true);
  act(() => send('BA'));
  await waitFor(() => expect(game().error).toBe('retry'));
  act(() => send('retry'));
  await waitFor(() => expect(game().plan.owned).toEqual([]));
  act(() => send('BA'));
  await waitFor(() => expect(game().plan.owned).toEqual(['BA']));
  const saved = game();
  await act(async () => history.back());
  await waitFor(() => expect(result.current.active).toBeUndefined());
  await act(async () => history.forward());
  await waitFor(() => expect(game()).toBe(saved));
  expect(transport).toHaveBeenCalledTimes(6);
});

async function navigate(move: () => void) {
  await act(async () => {
    const changed = new Promise((resolve) =>
      window.addEventListener('popstate', resolve, { once: true }),
    );
    move();
    await changed;
  });
}

it.each(['failure', 'back', 'mismatch'])('leaves a rival cleanly on %s', async (mode) => {
  const { finishedYear } = await import('./game/finished-year.test-support');
  const game = finishedYear(0);
  const { startTrial } = await import('./game/finale-state');
  const trial = {
    ...startTrial(game),
    phase: 'result',
    stored: true,
    summary: { safe: 1000, stars: 3, days: '.'.repeat(1000), causes: [], forecast: [] },
  };
  const entry = { screen: 'game', riverside: 'race' };
  const saved = mode === 'mismatch' ? { ...game, rules: { ...game.rules, version: '2' } } : game;
  const resume = { game: saved, trial, key: 'race' };
  history.replaceState({ ...entry, stage: 'result', attempt: trial }, '');
  history.pushState({ ...entry, stage: 'rival', resume }, '');
  const transport = vi.fn<typeof fetch>();
  let finish!: (response: Response) => void;
  transport.mockReturnValueOnce(
    new Promise<Response>((resolve) => {
      finish = resolve;
    }),
  );
  vi.stubGlobal('fetch', transport);
  const base = bundledWorld.load({ nightShare: 1, timers: 'SYNCHRONISED', batteryShare: 0 });
  const { result } = renderHook(() => useGame(base));
  await waitFor(() => expect(transport).toHaveBeenCalledOnce());
  expect(result.current.finale.rival.playing).toBe(false);
  if (mode === 'back') {
    await navigate(() => history.back());
  }
  const status = mode === 'back' ? 'start' : 'loading';
  await waitFor(() => expect(result.current.status).toBe(status));
  if (mode === 'failure') {
    finish(new Response(null, { status: 503 }));
  } else {
    transport.mockResolvedValueOnce(Response.json(game.plan));
    finish(Response.json(game.rules));
  }
  await waitFor(() => expect(history.state.stage).toBe('result'));
  expect(result.current.status).toBe('start');
  expect(result.current.finale.rival.playing).toBe(false);
  expect(result.current.finale.active).toBeUndefined();
  expect(result.current.active).toBeUndefined();
  expect(transport.mock.calls.some(([, init]) => init?.method === 'POST')).toBe(false);
  await navigate(() => history.forward());
  expect(result.current.finale.active).toBeUndefined();
  act(() => result.current.how());
  expect(result.current.welcome).toBe(true);
  history.replaceState(null, '');
});

it.each(['attempt', 'watched'])(
  'ignores a %s from a game outside memory after reloading My years',
  async (field) => {
    const { game } = await import('./game/finished-year.test-support');
    const list = { screen: 'years', riverside: 'library' };
    history.replaceState(list, '');
    const transport = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(Response.json(game.rules))
      .mockResolvedValueOnce(Response.json(game.plan));
    vi.stubGlobal('fetch', transport);
    const base = bundledWorld.load({ nightShare: 1, timers: 'SYNCHRONISED', batteryShare: 0 });
    const { result } = renderHook(() => useGame(base, 0));
    await waitFor(() => expect(result.current.active).toBeDefined());
    history.pushState(
      {
        ...list,
        screen: 'game',
        stage: field === 'attempt' ? 'result' : 'day',
        [field]: { version: game.rules.version, stored: true },
      },
      '',
    );
    await navigate(() => history.back());
    expect(result.current.library).toBe(true);
    await navigate(() => history.forward());
    expect(result.current.finale.active).toBeUndefined();
    expect(result.current.active).toBeUndefined();
    expect(transport).toHaveBeenCalledTimes(2);
    history.replaceState(null, '');
  },
);

it('follows changes both ways, honours scrubbing and resets on a delayed season', async () => {
  const { game } = await import('./game/finished-year.test-support');
  const { answer } = await import('./game/campaign.test-support');
  const plan = (step: number, selection = game.selection) => ({
    ...answer(selection),
    gridStar: true,
    hardDay: { ...hardDay, step },
  });
  let release!: (response: Response) => void;
  const winter = new Promise<Response>((resolve) => {
    release = resolve;
  });
  const transport = vi
    .fn<typeof fetch>()
    .mockResolvedValueOnce(Response.json(game.rules))
    .mockResolvedValueOnce(Response.json(plan(28)))
    .mockResolvedValueOnce(Response.json(plan(40, { ...game.selection, owned: ['BA'] })))
    .mockReturnValueOnce(winter)
    .mockResolvedValueOnce(
      Response.json(plan(42, { ...game.selection, season: 'WINTER', full: true })),
    );
  vi.stubGlobal('fetch', transport);
  vi.stubGlobal('matchMedia', () => ({ matches: false }));
  const base = bundledWorld.load({ nightShare: 1, timers: 'SYNCHRONISED', batteryShare: 0 });
  const { result } = renderHook(() => useGame(base));
  await act(() => result.current.autumn());
  const step = () => result.current.active!.step;
  expect(step()).toBe(28);
  const { send } = result.current;
  act(() => send('BA'));
  await waitFor(() => expect(step()).toBeGreaterThan(28));
  await waitFor(() => expect(step()).toBe(40));
  act(() => send('BA'));
  await waitFor(() => expect(step()).toBeLessThan(40));
  await waitFor(() => expect(step()).toBe(28));
  act(() => send('BA'));
  await waitFor(() => expect(step()).toBeGreaterThan(28));
  act(() => result.current.scrub(8));
  act(() => send('BA'));
  expect(step()).toBe(8);
  await navigate(() => history.back());
  await navigate(() => history.forward());
  expect(step()).toBe(8);
  act(() => send('play'));
  act(() => send('skip'));
  act(() => send('next'));
  expect(step()).toBe(8);
  release(Response.json(plan(27, { ...game.selection, season: 'WINTER' })));
  await waitFor(() => expect(step()).toBe(27));
  act(() => send('full'));
  await waitFor(() => expect(step()).toBeGreaterThan(27));
  act(() => send('play'));
  expect(step()).toBe(0);
  expect(result.current.active!.game.phase).toBe('play');
  history.replaceState(null, '');
});

it('opens My years on the typical evening and starts a fresh year at the hard step', async () => {
  const { game } = await import('./game/finished-year.test-support');
  const plan = { ...game.plan, hardDay: { ...hardDay, step: 28 } };
  vi.stubGlobal(
    'fetch',
    vi.fn<typeof fetch>(async (url) => {
      const path = typeof url === 'string' ? url : '';
      return Response.json(
        path.endsWith('/rules')
          ? game.rules
          : path.includes('/plans/')
            ? plan
            : { available: false },
      );
    }),
  );
  const base = bundledWorld.load({ nightShare: 1, timers: 'SYNCHRONISED', batteryShare: 0 });
  const { result } = renderHook(() => useGame(base));
  await act(() => result.current.openYears());
  expect(result.current.active!.step).toBe(26);
  expect(result.current.active!.district.forecast).toBe(false);
  const list = () => render(result.current.active!.futurePanel);
  const first = list();
  fireEvent.click(screen.getByText('Start my first year'));
  first.unmount();
  expect(result.current.active!.step).toBe(28);
  act(() => result.current.scrub(55));
  await navigate(() => history.back());
  expect(result.current.active!.step).toBe(26);
  list();
  fireEvent.click(screen.getByText('Start my first year'));
  expect(result.current.active!.step).toBe(28);
  history.replaceState(null, '');
});

it('opens a failed first season plan directly at its own step after retry', async () => {
  const { game } = await import('./game/finished-year.test-support');
  const autumn = { ...game.plan, gridStar: true, hardDay: { ...hardDay, step: 28 } };
  const winter = { ...autumn, season: 'WINTER', hardDay: { ...hardDay, step: 27 } };
  let online = false;
  vi.stubGlobal(
    'fetch',
    vi.fn<typeof fetch>(async (url) => {
      const path = typeof url === 'string' ? url : '';
      if (path.includes('WINTER') && !online) {
        throw new Error();
      }
      return Response.json(
        path.endsWith('/rules') ? game.rules : path.includes('WINTER') ? winter : autumn,
      );
    }),
  );
  const base = bundledWorld.load({ nightShare: 1, timers: 'SYNCHRONISED', batteryShare: 0 });
  const { result } = renderHook(() => useGame(base));
  await act(() => result.current.autumn());
  act(() => result.current.scrub(8));
  const { send } = result.current;
  act(() => send('play'));
  act(() => send('skip'));
  act(() => send('next'));
  await waitFor(() => expect(result.current.active!.game.error).toBe('retry'));
  expect(result.current.active!.step).toBe(8);
  online = true;
  act(() => send('retry'));
  await waitFor(() => expect(result.current.active!.game.plan.season).toBe('WINTER'));
  expect(result.current.active!.step).toBe(27);
  history.replaceState(null, '');
});
