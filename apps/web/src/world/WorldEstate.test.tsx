// SPDX-FileCopyrightText: 2026 Kilovista contributors
// SPDX-License-Identifier: Apache-2.0

import { act, fireEvent, render, screen, within } from '@testing-library/react';
import axe from 'axe-core';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { address, readView } from './world-view';
import { worldEstateRequested } from '../navigation/view-state';
import { i18n } from '../i18n';
import { clock } from '../ui/format';
import { BlockPanel, blockReading } from './WorldBlock';
import { WorldEstate } from './WorldEstate';
import { WorldHousePanel } from './WorldHousePanel';
import { bundledWorld, worldStep, type District, type WorldSource } from './world-preview';

describe('Riverside estate views', () => {
  beforeEach(() => {
    localStorage.setItem('kilovista.welcome', 'shown');
    vi.stubGlobal('matchMedia', () => ({
      matches: true,
      addEventListener: vi.fn<MediaQueryList['addEventListener']>(),
      removeEventListener: vi.fn<MediaQueryList['removeEventListener']>(),
    }));
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null);
  });

  afterEach(async () => {
    vi.useRealTimers();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
    history.replaceState(null, '', '/');
    await i18n.changeLanguage('en');
  });

  it.each(['0.5', '1'])('rejects %s outside the percentage steps', (value) => {
    expect(readView('?night=' + value + '&battery=' + value)).toMatchObject({
      nightShare: 0,
      batteryShare: 0,
    });
  });

  it('round-trips every night percentage with batteries and a focused house', () => {
    for (let percent = 0; percent <= 100; percent += 5) {
      const view = {
        block: false,
        estate: 'B',
        house: 12,
        nightShare: percent / 100,
        timers: 'COORDINATED',
        batteryShare: 0.5,
      } as const;
      history.replaceState(null, '', address(view));
      expect(worldEstateRequested(new URLSearchParams(location.search))).toBe(true);
      expect(readView()).toEqual(view);
    }
  });

  it('restores block C and reads the saved 22:00 step including its garage', () => {
    history.replaceState(null, '', '/?world=district&level=block&night=100');
    expect(worldEstateRequested(new URLSearchParams(location.search))).toBe(true);
    const { container } = render(<WorldEstate />);
    expect(container.querySelectorAll('.detail-stage .district-goals .ui-icon')).toHaveLength(3);
    expect(container.querySelector('.block-levers')).not.toHaveAttribute('open');
    fireEvent.change(screen.getByRole('slider', { name: 'Estate timeline' }), {
      target: { value: '40' },
    });
    const panel = screen.getByRole('region', { name: 'Building demand' });
    expect(panel).toHaveTextContent('100.0 kW');
    expect(panel).toHaveTextContent('57.6 kW');
    expect(panel).toHaveTextContent('34.3 kW');
    expect(panel).toHaveTextContent('100.0 kW / 250 kW');
    expect(panel).toHaveTextContent('Within rating');
    expect(panel).toHaveTextContent('40% at 22:00');
    expect(container.querySelector('.block-frame svg')).toBeVisible();
    fireEvent.click(screen.getByRole('button', { name: 'Floors 9–12 · 2.7 kW' }));
    expect(screen.getAllByText('Readings are per group of floors.')).toHaveLength(2);
  });

  it('keeps the block clock when changing timers and localizes the floor hint', async () => {
    await i18n.changeLanguage('pl');
    history.replaceState(null, '', '/?world=district&level=block&night=100');
    const { container } = render(<WorldEstate />);
    fireEvent.change(container.querySelector('.world-time-track input')!, {
      target: { value: '40' },
    });
    fireEvent.click(screen.getByText('Ustawienia'));
    fireEvent.click(screen.getByRole('button', { name: 'Skoordynowane' }));
    expect(container.querySelector('.world-time')).toHaveTextContent('22:00');
    expect(container.querySelector('.block-demand')).toHaveTextContent('56,8 kW');
    fireEvent.click(screen.getByRole('button', { name: 'Piętra 1–4 2,4 kW' }));
    expect(screen.getAllByText('Odczyty dotyczą grup pięter.')).toHaveLength(2);
  });

  it('separates the instantaneous limit from the strict peak objective', () => {
    const day = bundledWorld.load({ nightShare: 1, timers: 'SYNCHRONISED', batteryShare: 0 });
    const overloaded = {
      ...day,
      blockReady: false,
      blockRatio: [1, 1.1, ...day.blockRatio.slice(2)],
      block: [250000, 275000].map((connectionW) => ({ ...day.block[0]!, connectionW })),
    };
    expect(blockReading(overloaded, day, 0)).toMatchObject({ within: true, below: false });
    const { container } = render(<BlockPanel reading={blockReading(overloaded, day, 1)} />);
    expect(screen.getByText(/Over rating/)).toBeVisible();
    expect(container.querySelectorAll('.district-goals [data-met=false]')).toHaveLength(2);
  });

  it('reads only the linked selection and comparison through zoom and back', async () => {
    vi.useFakeTimers();
    history.replaceState(null, '', '/?world=district&night=55&timers=coordinated&battery=25');
    const load = vi.fn<WorldSource['load']>(({ timers }) =>
      bundledWorld.load({ nightShare: 1, timers, batteryShare: 0 }),
    );
    const { container } = render(<WorldEstate source={{ load }} />, { reactStrictMode: true });
    const settle = () => act(() => vi.advanceTimersByTimeAsync(500));
    await settle();
    expect(load.mock.calls.map(([selection]) => selection)).toEqual([
      { nightShare: 0.55, timers: 'COORDINATED', batteryShare: 0.25 },
      { nightShare: 0.55, timers: 'SYNCHRONISED', batteryShare: 0.25 },
    ]);
    const loading = container.querySelectorAll('meter')[1]!.value;
    fireEvent.click(screen.getByRole('button', { name: /Estate A/ }));
    await settle();
    expect(container.querySelector('meter')!.value).toBe(loading);
    fireEvent.change(screen.getByRole('combobox'), { target: { value: '12' } });
    await settle();
    expect(screen.getByText('Cost today')).toBeVisible();
    expect(screen.getByText('Car charging')).toBeVisible();
    for (let i = 0; i < 2; i++) {
      fireEvent.keyDown(window, { key: 'Escape' });
      await settle();
    }
    fireEvent.click(screen.getByRole('button', { name: /Block C/ }));
    await settle();
    fireEvent.keyDown(window, { key: 'Escape' });
    await settle();
    expect(load).toHaveBeenCalledTimes(2);
    fireEvent.change(screen.getByRole('slider', { name: /Homes charging/ }), {
      target: { value: '60' },
    });
    await settle();
    expect(load).toHaveBeenCalledTimes(4);
  });

  it('reads a synchronised Estate A link once', async () => {
    vi.useFakeTimers();
    history.replaceState(null, '', '/?world=estate&estate=A&night=25');
    const load = vi.fn<WorldSource['load']>(() =>
      bundledWorld.load({ nightShare: 0, timers: 'SYNCHRONISED', batteryShare: 0 }),
    );
    render(<WorldEstate source={{ load }} />);
    await act(() => vi.advanceTimersByTimeAsync(500));
    expect(screen.getByRole('heading', { name: 'Estate A' })).toBeVisible();
    expect(load).toHaveBeenCalledExactlyOnceWith(
      { nightShare: 0.25, timers: 'SYNCHRONISED', batteryShare: 0 },
      expect.any(AbortSignal),
    );
  });

  it('debounces all levers and ignores a late result after returning to a saved day', async () => {
    vi.useFakeTimers();
    history.replaceState(null, '', '/?world=district&night=100');
    const load = vi.fn<WorldSource['load']>();
    const late = bundledWorld.load({ nightShare: 0, timers: 'SYNCHRONISED', batteryShare: 0 });
    load.mockImplementation(
      () =>
        new Promise<District>((resolve) => {
          setTimeout(() => resolve(late), 100);
        }),
    );
    render(<WorldEstate source={{ load }} />);
    const night = screen.getByRole('slider', { name: /Homes charging/ });
    fireEvent.change(night, { target: { value: '75' } });
    await act(() => vi.advanceTimersByTimeAsync(200));
    fireEvent.click(screen.getByRole('button', { name: 'Coordinated' }));
    fireEvent.click(screen.getByRole('button', { name: '50%' }));
    expect(location.search).toBe('?world=district&night=75&timers=coordinated&battery=50');
    const question = screen.getByText('Cheap charging, safe grid?');
    expect(question.parentElement).toContainElement(screen.getByText('Updating…'));
    await act(() => vi.advanceTimersByTimeAsync(299));
    expect(load).not.toHaveBeenCalled();
    await act(() => vi.advanceTimersByTimeAsync(1));
    expect(load.mock.calls.map(([request]) => request.timers)).toEqual([
      'COORDINATED',
      'SYNCHRONISED',
    ]);
    fireEvent.click(screen.getByRole('button', { name: '0%' }));
    fireEvent.change(night, { target: { value: '100' } });
    expect(load.mock.calls[0]![1].aborted).toBe(true);
    await act(() => vi.advanceTimersByTimeAsync(100));
    expect(screen.getByText('(−69 pts)')).toBeVisible();
    expect(screen.queryByText('Updating…')).toBeNull();
    expect(question).toBeVisible();
  });

  it('restores a live URL, keeps the saved grid through failure and retries', async () => {
    vi.useFakeTimers();
    history.replaceState(null, '', '/?world=district&night=75&timers=coordinated&battery=50');
    const load = vi.fn<WorldSource['load']>().mockRejectedValue(new Error('offline'));
    render(<WorldEstate source={{ load }} />);
    expect(screen.getByRole('slider', { name: /Homes charging/ })).toHaveValue('75');
    expect(screen.getByRole('button', { name: '50%' })).toHaveAttribute('aria-pressed', 'true');
    const grid = screen.getByRole('region', { name: 'Grid health' });
    const first = grid.textContent;
    await act(() => vi.advanceTimersByTimeAsync(300));
    expect(screen.getByRole('alert')).toHaveTextContent('Live results unavailable');
    expect(grid.textContent).toBe(first);
    load.mockImplementation(({ timers }) =>
      bundledWorld.load({ timers, nightShare: 0, batteryShare: 0 }),
    );
    fireEvent.click(screen.getByRole('button', { name: 'Retry' }));
    await act(() => vi.advanceTimersByTimeAsync(300));
    expect(screen.queryByRole('alert')).toBeNull();
    expect(grid.textContent).not.toBe(first);
  });

  it('falls back to the district SVG and all four controls without WebGL', () => {
    const { container } = render(<WorldEstate />);
    fireEvent.click(
      screen.getByRole('button', { name: 'Free play Try the grid with sliders. No stars.' }),
    );
    expect(container.querySelector('.district-map svg')).toBeInTheDocument();
    expect(container.querySelector('canvas')).toBeNull();
    const sites = container.querySelectorAll('button[data-site][data-tone]');
    expect(sites[0]).toHaveTextContent('80 homes');
    expect(sites[1]).toHaveTextContent('60 homes');
    expect(container.querySelector('.start-hint')).toHaveTextContent('Move the charging');
    expect(container.querySelectorAll('.game-peaks meter')).toHaveLength(4);
    expect(container.querySelectorAll('.game-ticks span')).toHaveLength(5);
    expect(Array.from(sites, (button) => button.getAttribute('data-site'))).toEqual([
      'A',
      'B',
      'station',
      'C',
    ]);
    fireEvent.click(screen.getByRole('button', { name: /Substation/ }));
    expect(screen.getByRole('heading', { name: 'Grid health' })).toHaveFocus();
  });

  it('pushes levels, replaces levers and restores them on the same timeline', async () => {
    const push = vi.spyOn(history, 'pushState');
    const replace = vi.spyOn(history, 'replaceState');
    const { container } = render(<WorldEstate />);
    fireEvent.click(
      screen.getByRole('button', { name: 'Free play Try the grid with sliders. No stars.' }),
    );
    expect(push).toHaveBeenCalledExactlyOnceWith({ freePlay: true }, '', '/');
    expect(replace).not.toHaveBeenCalled();
    const timeline = screen.getByRole('slider', { name: 'Estate timeline' });
    expect(timeline).toHaveAttribute('aria-valuetext', '18:30');
    fireEvent.change(timeline, { target: { value: '95' } });
    fireEvent.click(screen.getByRole('button', { name: 'Play again' }));
    expect(timeline).toHaveValue('0');
    fireEvent.click(screen.getByRole('button', { name: 'Pause' }));
    fireEvent.change(timeline, { target: { value: '40' } });
    fireEvent.click(screen.getByRole('button', { name: /Estate B/ }));
    fireEvent.change(screen.getByRole('combobox'), { target: { value: '12' } });
    fireEvent.click(screen.getByRole('button', { name: 'Coordinated' }));
    expect(push).toHaveBeenCalledTimes(3);
    expect(replace).toHaveBeenCalledOnce();
    await act(async () => history.back());
    await screen.findByRole('region', { name: 'Local grid' });
    expect(location.search).toBe('?world=estate&estate=B');
    await act(async () => history.back());
    await screen.findByRole('button', { name: /Estate B/ });
    expect(location.search).toBe('');
    await act(async () => history.forward());
    await screen.findByRole('combobox');
    await act(async () => history.forward());
    await screen.findByRole('region', { name: 'House 12' });
    expect(screen.getByText('Coordinated').closest('button')).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    fireEvent.click(container.querySelector('.kv-breadcrumb a')!);
    expect(location.search).toBe('?world=district&timers=coordinated');
    expect(timeline).toBeInTheDocument();
    expect(timeline).toHaveValue('40');
  });

  it('keeps the step through timers, estate B, a house and two Escape presses', () => {
    history.replaceState(null, '', '/?world=district&night=100');
    const { container } = render(<WorldEstate />);
    const timeline = screen.getByRole('slider', { name: 'Estate timeline' });
    fireEvent.change(timeline, { target: { value: '40' } });
    const grid = screen.getByRole('region', { name: 'Grid health' });
    const station = screen.getByRole('button', { name: /Substation/ });
    expect(station).toHaveAttribute('data-tone', 'overload');
    expect(station.querySelector('strong svg')).toBeInTheDocument();
    expect(grid).toHaveTextContent('Next warning · Substation 22:00');
    expect(grid.querySelector('[data-met=false]')).toHaveTextContent(
      'Keep the substation below 100%',
    );
    fireEvent.click(screen.getByRole('button', { name: 'Spread 22–02' }));
    expect(grid).toHaveTextContent('57%');
    expect(grid).toHaveTextContent('(−48 pts)');
    expect(grid.querySelectorAll('[data-met=true]')).toHaveLength(2);
    fireEvent.click(screen.getByRole('button', { name: /Block C/ }));
    expect(location.search).toBe('?world=district&level=block&night=100&timers=staggered');
    expect(container.querySelector('.kv-breadcrumb')).toHaveTextContent('RiversideBlock C');
    expect(container.querySelector('#world-heading')).toHaveFocus();
    expect(container.querySelectorAll('.block-band')).toHaveLength(3);
    fireEvent.keyDown(window, { key: 'Escape' });
    expect(location.search).toBe('?world=district&night=100&timers=staggered');
    fireEvent.click(screen.getByRole('button', { name: /Estate B/ }));
    expect(container.querySelector('#world-heading')).toHaveFocus();
    expect(container.querySelectorAll('.detail-stage .game-peaks > div')).toHaveLength(4);
    expect(container.querySelectorAll('.game-ticks span')).toHaveLength(5);
    expect(container.querySelectorAll('.world-map-house')).toHaveLength(60);
    expect(container.querySelectorAll('.world-map-feeder')).toHaveLength(3);
    fireEvent.change(screen.getByRole('combobox', { name: 'Choose a house' }), {
      target: { value: '12' },
    });
    expect(container.querySelector('.kv-breadcrumb')).toHaveTextContent(
      'RiversideEstate BHouse 12',
    );
    fireEvent.click(screen.getByRole('button', { name: 'Coordinated' }));
    expect(location.search).toBe('?world=estate&estate=B&house=12&night=100&timers=coordinated');
    expect(screen.getByRole('region', { name: 'House 12' })).toHaveTextContent('At 22:00');
    fireEvent.keyDown(window, { key: 'Escape' });
    expect(screen.getByRole('region', { name: 'Local grid' })).toBeVisible();
    fireEvent.keyDown(window, { key: 'Escape' });
    expect(location.search).toBe('?world=district&night=100&timers=coordinated');
    expect(timeline).toHaveValue('40');
    expect(screen.getByRole('region', { name: 'Grid health' })).toHaveTextContent('(−69 pts)');
  });

  it('restores a B house, share and timer policy from the URL', () => {
    history.replaceState(null, '', '/?world=estate&estate=B&house=59&night=50&timers=staggered');
    render(<WorldEstate />);
    expect(screen.getByRole('region', { name: 'House 59' })).toBeVisible();
    expect(screen.getByRole('button', { name: 'Spread 22–02' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    expect(screen.getByRole('slider', { name: /Homes charging/ })).toHaveAttribute(
      'aria-valuetext',
      '50%',
    );
  });

  it('shows the peak shift and preserves the clock when choosing a new share', () => {
    history.replaceState(null, '', '/?world=estate');
    const { container } = render(<WorldEstate />);
    const timeline = screen.getByRole('slider', { name: 'Estate timeline' });
    const lever = screen.getByRole('slider', { name: 'Homes charging at the night rate' });
    const grid = screen.getByRole('region', { name: 'Local grid' });
    expect(within(grid).getByText('97% at 18:30')).toBeVisible();
    expect(within(grid).getByText('25% at 07:30')).toBeVisible();

    fireEvent.change(timeline, { target: { value: '40' } });
    expect(timeline).toHaveAttribute('aria-valuetext', '22:00');
    const next = container.querySelector('.world-next')!;
    expect(next).toHaveTextContent('Night peak · 07:30');

    fireEvent.change(lever, { target: { value: '100' } });
    expect(timeline).toHaveValue('40');
    expect(lever).toHaveAttribute('aria-valuetext', '100%');
    const warning = container.querySelector('.world-peak[data-warning="true"]')!;
    expect(warning).toHaveTextContent('Night peak103% at 22:00');
    expect(grid).toHaveTextContent('53% at 19:00');
    expect(next).toHaveTextContent('Night peak · 22:00');
    const meter = within(grid).getByRole('meter', { name: 'Transformer loading' });
    expect(meter).toHaveAttribute('data-tone', 'overload');
    expect(meter).toHaveAttribute('aria-valuetext', '102.7%');

    fireEvent.change(lever, { target: { value: '50' } });
    expect(within(grid).getByText('76% at 19:30')).toBeVisible();
  });

  it.each([
    ['en', 'Energy flow', 'Grid limits'],
    ['pl', 'Przepływ energii', 'Limity sieci'],
  ])('names both layer controls in %s', async (language, flow, limits) => {
    await i18n.changeLanguage(language);
    render(<WorldEstate />);
    fireEvent.click(document.querySelector('.explore')!);
    expect(screen.getByRole('checkbox', { name: flow })).toHaveAccessibleName(flow);
    expect(screen.getByRole('checkbox', { name: limits })).toHaveAccessibleName(limits);
  });

  it('selects one of 80 houses and returns by Escape and the back button', () => {
    history.replaceState(null, '', '/?world=estate#scene');
    render(<WorldEstate />);
    const picker = screen.getByRole('combobox', { name: 'Choose a house' });
    expect(within(picker).getAllByRole('option', { name: /^House / })).toHaveLength(80);
    expect(within(picker).getByRole('option', { name: 'House 65 · Car · Solar' })).toBeVisible();
    fireEvent.change(picker, { target: { value: '65' } });
    expect(screen.getByRole('region', { name: 'House 65' })).toBeVisible();
    expect(location.search).toBe('?world=estate&house=65');
    fireEvent.keyDown(picker, { key: 'Escape' });
    expect(screen.getByRole('region', { name: 'Local grid' })).toBeVisible();
    expect(location.search).toBe('?world=estate');
    expect(location.hash).toBe('#scene');
    fireEvent.click(screen.getByRole('button', { name: 'View house' }));
    expect(screen.getByRole('region', { name: 'House 65' })).toBeVisible();

    fireEvent.change(picker, { target: { value: '0' } });
    expect(screen.getByRole('region', { name: 'House 0' })).toBeVisible();
    fireEvent.click(screen.getByRole('button', { name: 'Back to estate' }));
    expect(screen.getByRole('region', { name: 'Local grid' })).toBeVisible();
    expect(picker).toHaveFocus();
    expect(picker).toHaveValue('');
  });

  it('labels net export and renders a departure miss in kWh', () => {
    const run = bundledWorld.load({ nightShare: 0, timers: 'SYNCHRONISED', batteryShare: 0 }).A;
    const house = run.houses[65]!;
    const exporting = run.houseNetW[house.id]!.findIndex((watts) => watts < -50);
    const altered = {
      ...run,
      cars: run.cars.map((car) =>
        car.houseId === house.id ? { ...car, shortWh: 1250, ready: false } : car,
      ),
    };
    render(
      <WorldHousePanel house={house} run={altered} step={exporting} onBack={vi.fn<() => void>()} />,
    );
    expect(screen.getByText('Grid export', { selector: 'dt [aria-hidden="false"]' })).toBeVisible();
    expect(screen.getByText(/Car 1\.3 kWh short at/)).toBeVisible();
  });

  it('restores a house and reads its 22:00 story from the selected bundle run', async () => {
    history.replaceState(null, '', '/?world=estate&house=65');
    const { container } = render(<WorldEstate />);
    const picker = screen.getByRole('combobox', { name: 'Choose a house' });
    expect(picker).toHaveValue('65');
    expect(container.querySelectorAll('.world-house-readings.game-peaks dd')).toHaveLength(4);
    const region = screen.getByRole('region', { name: 'House 65' });
    const timeline = screen.getByRole('slider', { name: 'Estate timeline' });
    fireEvent.change(timeline, { target: { value: '40' } });
    expect(within(region).getByText('Car charging').parentElement).toHaveTextContent('0.0 kW');
    fireEvent.change(screen.getByRole('slider', { name: 'Homes charging at the night rate' }), {
      target: { value: '100' },
    });
    expect(within(region).getByRole('heading', { name: 'At 22:00' })).toBeVisible();
    const run = bundledWorld.load({ nightShare: 1, timers: 'SYNCHRONISED', batteryShare: 0 }).A;
    const car = run.cars.find(({ houseId }) => houseId === 65)!;
    const kw = (watts: number) => `${(watts / 1000).toFixed(1)} kW`;
    const values = {
      Solar: kw(run.housePvW[65]![40]!),
      'Household load': kw(run.houseBaseW[65]![40]!),
      'Car charging': kw(car.chargingW[40]!),
      'Grid import': kw(run.houseNetW[65]![40]!),
      'Cost today': new Intl.NumberFormat('en', {
        style: 'currency',
        currency: 'PLN',
        currencyDisplay: 'narrowSymbol',
      }).format(run.houseCost[65]!),
    };
    for (const [label, value] of Object.entries(values)) {
      const term = within(region)
        .getByText(label, { selector: 'dt, dt [aria-hidden="false"]' })
        .closest('dt')!;
      expect(term.nextElementSibling?.textContent).toBe(value);
    }
    const departure = clock(worldStep(car.departure));
    expect(within(region).getByText(`Car ready by ${departure}`)).toBeVisible();
    expect(region).toHaveTextContent('Its feeder: Feeder 4 · 113.8%');
    expect(within(region).getByText('103% at 22:00')).toBeVisible();
    expect((await axe.run(container)).violations).toEqual([]);
    fireEvent.click(within(region).getByRole('button', { name: 'Back to estate' }));
    expect(timeline).toHaveValue('40');
  });

  it.each(['', 'abc', '80', '12&house=3'])('ignores invalid house query %s', (param) => {
    history.replaceState(null, '', `/?world=estate&house=${param}`);
    render(<WorldEstate />);
    expect(screen.getByRole('region', { name: 'Local grid' })).toBeVisible();
  });

  it('provides localised, named controls and a live SVG fallback', async () => {
    history.replaceState(null, '', '/?world=estate');
    const { container } = render(<WorldEstate />);
    expect(
      screen.getByRole('figure', { name: 'Estate map with four streets and a transformer' }),
    ).toBeVisible();
    expect(container.querySelectorAll('.world-map-house')).toHaveLength(80);
    expect(container.querySelectorAll('.world-map-flow')).toHaveLength(80);
    fireEvent.click(screen.getByRole('checkbox', { name: 'Energy flow' }));
    expect(container.querySelectorAll('.world-map-flow')).toHaveLength(0);
    fireEvent.click(screen.getByRole('checkbox', { name: 'Grid limits' }));
    expect(container.querySelectorAll('.world-map-feeder')).toHaveLength(0);
    expect(screen.getByRole('button', { name: 'Play' })).toBeVisible();
    expect(screen.getByText('Layers and limits', { selector: 'summary' })).toBeVisible();
    expect((await axe.run(container)).violations).toEqual([]);
  });
});
