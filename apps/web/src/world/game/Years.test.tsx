// SPDX-FileCopyrightText: 2026 Kilovista contributors
// SPDX-License-Identifier: Apache-2.0

import type { CampaignWeather } from '../../api/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { gameEntry } from '../../navigation/game-history';
import { yearFrame, type Archive, type Launch } from './Years';
import { loadCampaign, planKey } from '../world-campaign';
import { answer } from './campaign.test-support';
import { game } from './finished-year.test-support';
import { rivalPlan } from './finale-state';
import { encode } from './year-code';
import { years, type Year } from './year-store';
import { writeYears } from './year-store.test-support';
import { difference, type Source } from './year-replay';

const weather: CampaignWeather = {
  temperatureC: Array.from({ length: 1000 }, (_, i) => i - 200),
  sun: Array.from({ length: 1000 }, (_, i) => i),
  version: '1',
};
const plan = rivalPlan([], false, false);
const year: Year = {
  seed: 123,
  version: '1',
  name: 'First',
  stars: 8,
  safe: 750,
  days: '.F..'.repeat(250),
  date: new Date(0).toISOString(),
  seasons: [plan, plan, plan, plan],
  finale: plan,
};
const source: Source = {
  rules: game.rules,
  cached: () => game.plan,
  read: () => Promise.resolve(game.plan),
};
const launch = vi.fn<Launch>();
const open = vi.fn<(archive: Archive) => void>();
function view(archive?: Archive) {
  const { header, futurePanel, tags } = yearFrame(source, game, archive, open, launch);
  return (
    <>
      {header}
      {futurePanel}
      {tags}
    </>
  );
}
const click = (text: string) => fireEvent.click(screen.getByText(text));
beforeEach(() => {
  history.replaceState({ screen: 'years', riverside: 'test' }, '');
  vi.stubGlobal('matchMedia', () => ({ matches: true }));
  vi.stubGlobal(
    'fetch',
    vi.fn<typeof fetch>(async (url) => {
      const path = String(typeof url === 'string' ? url : '');
      const body = path.includes('/weather')
        ? weather
        : path.includes('/advice')
          ? { version: '1', change: null, best: 4 }
          : { available: false };
      return Response.json(body);
    }),
  );
  const draw = () => undefined;
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue({
    setTransform: draw,
    clearRect: draw,
    beginPath: draw,
    arc: draw,
    stroke: draw,
    fill: draw,
  } as unknown as CanvasRenderingContext2D);
  writeYears([year]);
});
afterEach(() => {
  localStorage.clear();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  vi.clearAllMocks();
  history.replaceState(null, '');
});
it('keeps archive navigation when watching a day before playing a new game', () => {
  render(view({ year, weather }));
  click('Watch such a day');
  const watched = launch.mock.calls[0]?.[1];
  history.replaceState({ stage: 'day', watched, archiveDepth: 1 }, '');
  expect(gameEntry()).toMatchObject({ archiveDepth: 1, watched: { seasons: year.seasons } });
});

it('leaves the entire archive from the logo', () => {
  for (const listDepth of [1, 2, 3]) {
    history.pushState({ screen: 'years', listDepth }, '');
  }
  const go = vi.spyOn(history, 'go').mockImplementation(() => {});
  render(yearFrame(source, game, undefined, open, launch).header);
  fireEvent.click(screen.getByRole('link', { name: /Kilovista/ }));
  expect(go).toHaveBeenCalledWith(-3);
});
it('reads local strips, rejects invalid codes and opens a field', async () => {
  writeYears([year, { ...year, version: '2', name: 'Invalid' }]);
  render(view());
  expect(screen.queryByText('Invalid')).toBeNull();
  expect(screen.getAllByRole('meter')).toHaveLength(4);
  click('Enter a code');
  const input = screen.getByRole('textbox');
  fireEvent.change(input, { target: { value: 'xyz' } });
  click('Save year');
  await screen.findByText('Check the code.');
  await waitFor(() => expect(screen.getByRole('button', { name: 'Save year' })).toBeEnabled());
  fireEvent.change(input, { target: { value: encode({ ...year, version: '2' }) } });
  click('Save year');
  await screen.findByText('Check the code.');
  await waitFor(() => expect(screen.getByRole('button', { name: 'Save year' })).toBeEnabled());
  click('First');
  await waitFor(() => expect(open).toHaveBeenCalledWith({ year, weather }));
});
it('renames, inspects by keyboard, checks advice and reuses the seed', async () => {
  const other = { ...year, version: '2', name: 'Other rules' };
  writeYears([year, other]);
  history.replaceState({ screen: 'archive' }, '');
  const { rerender } = render(view({ year, weather }));
  const title = screen.getByText('Winter overloads Estate B.');
  expect(title).toBeVisible();
  expect(screen.getByRole('heading', { name: /Not this time, 0 of 3 stars/ })).toHaveFocus();
  fireEvent.click(screen.getByLabelText('Rename'));
  fireEvent.blur(screen.getByLabelText('Year name'), { target: { value: 'Named' } });
  expect(years()[0]?.name).toBe('Named');
  expect(JSON.parse(localStorage.getItem('kilovista.years')!)).toContainEqual(other);
  const picker = document.querySelector('.future-picker')!;
  fireEvent.keyDown(picker, { key: 'ArrowRight' });
  fireEvent.click(picker, { detail: 0 });
  expect(launch.mock.calls[0]?.[1]?.number).toBe(50);
  click('Watch such a day');
  expect(launch.mock.calls[1]?.[1]?.number).toBe(26);
  click('What would have helped?');
  await waitFor(() => expect(open).toHaveBeenCalledTimes(2));
  rerender(view(open.mock.calls[1]![0]));
  click('Play this year again');
  expect(launch.mock.calls.at(-1)?.[0].seed).toBe(year.seed);
  rerender(view({ year, weather, advice: { version: '1', best: 12, change: null } }));
  expect(screen.getByText('No single change is enough.')).toBeVisible();
  expect(screen.getByRole('heading', { name: /Not this time/ })).toHaveFocus();
  rerender(
    view({
      year,
      weather,
      advice: {
        version: '1',
        best: 12,
        change: {
          gain: 12,
          days: [2],
          changes: [
            { item: 'BB', enabled: true, when: 'FINALE' },
            { item: 'WA', enabled: false, when: 'FINALE' },
          ],
        },
      },
    }),
  );
  expect(screen.getByText(/Battery B instead of insulation A/)).toBeVisible();
  expect(screen.getByRole('heading', { name: /Not this time/ })).toHaveFocus();
  await waitFor(() =>
    expect(screen.getByRole('button', { name: 'Try this change' })).toBeEnabled(),
  );
});
it('compares in season order and opens the losing plan on the shared seed', () => {
  const newer = {
    ...year,
    name: 'Second',
    safe: 1000,
    days: '.'.repeat(1000),
    finale: rivalPlan(['BB'], true, false),
  };
  const comparison = {
    newer,
    older: year,
    ...difference(newer, year),
    rescored: true,
    credit: { days: difference(newer, year).saved, item: 'BB', season: 'WINTER' as const },
  };
  const { rerender } = render(view({ comparison }));
  expect(screen.getByText('Battery B saves 250 winter nights.')).toBeVisible();
  expect(screen.getByText(/Second keeps 250/)).toHaveFocus();
  click('Watch a saved night');
  expect(launch.mock.calls[0]?.[1]).toMatchObject({ number: 2, seed: 123, full: false });
  rerender(view({ comparison: { ...comparison, credit: undefined } }));
  expect(screen.getByText(/Second keeps 250/)).toHaveFocus();
  rerender(view({ comparison: { ...comparison, tie: true } }));
  expect(screen.getByText('Both years are equally safe.')).toHaveFocus();
});

it('shows gross saves, losses and the changed safe count', () => {
  render(
    view({
      year,
      weather,
      advice: {
        version: '1',
        best: 2,
        change: {
          gain: 2,
          days: [2, 6, 10],
          changes: [{ item: 'BB', enabled: true, when: 'FINALE' }],
        },
      },
    }),
  );
  expect(screen.getByText('3 saved, 1 lost')).toBeVisible();
  expect(screen.getByText(/0 → 3 \/ 250 safe/).parentElement).toHaveAttribute('data-gold', 'true');
});
it('keeps the original red count without a change', () => {
  render(view({ year, weather, advice: { version: '1', best: 1, change: null } }));
  expect(screen.getByText(/0 \/ 250 safe/).parentElement).toHaveAttribute('data-gold', 'false');
});
it('replays a perfect year locally without checking options', () => {
  render(view({ year: { ...year, days: '.'.repeat(1000), safe: 1000 }, weather }));
  expect(screen.getByRole('heading', { name: /3 of 3 stars/ })).toHaveFocus();
  expect(screen.queryByText('What would have helped?')).toBeNull();
  click('Play this year again');
  expect(launch.mock.calls[0]?.[0].seed).toBe(123);
  expect(fetch).not.toHaveBeenCalled();
});
it('reports a failed delete and ignores a second click once deleted', () => {
  const back = vi.spyOn(history, 'back').mockImplementation(() => undefined);
  render(view({ year, weather }));
  vi.spyOn(Storage.prototype, 'setItem').mockImplementationOnce(() => {
    throw Error();
  });
  click('Delete');
  expect(screen.getByText('Couldn’t delete this year.')).toBeVisible();
  expect(back).not.toHaveBeenCalled();
  click('Delete');
  click('Delete');
  expect(back).toHaveBeenCalledOnce();
});
it('renaming can be cancelled and a typed name survives Back', () => {
  render(view({ year, weather }));
  const pencil = screen.getByLabelText('Rename');
  fireEvent.click(pencil);
  const input = screen.getByLabelText('Year name');
  fireEvent.change(input, { target: { value: 'Cancel' } });
  fireEvent.keyDown(input, { key: 'Escape' });
  expect(years()[0]!.name).toBe('First');
  fireEvent.click(pencil);
  fireEvent.change(screen.getByLabelText('Year name'), { target: { value: 'Remember' } });
  fireEvent(window, new PopStateEvent('popstate'));
  expect(years()[0]!.name).toBe('Remember');
});

it('uses the year total when advice leaves the selected area unchanged', () => {
  render(
    view({
      year,
      weather,
      advice: {
        version: '1',
        best: 12,
        change: { gain: 12, days: [], changes: [{ item: 'TS', enabled: true, when: 'FINALE' }] },
      },
    }),
  );
  expect(screen.getByText('● 750 → 762 / 1000')).toBeVisible();
  expect(screen.getByText('The bigger substation: 12 more safe days.')).toBeVisible();
  expect(screen.getByRole('heading', { name: /Not this time/ })).toHaveFocus();
});

it.each([800, 850, 950, 980])('rates the saved finale at %i safe days', (safe) => {
  const stars = [850, 950, 980].filter((n) => safe >= n).length;
  render(
    view({ year: { ...year, safe, days: '.'.repeat(safe) + 'F'.repeat(1000 - safe) }, weather }),
  );
  const verdict = stars ? 'You did it!' : 'Not this time';
  expect(
    screen.getByRole('heading', { name: verdict + ', ' + stars + ' of 3 stars' }),
  ).toHaveFocus();
});

it('starts from the list after more than 32 distinct plans have been read', async () => {
  writeYears([]);
  let plan = game.plan;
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
  const campaign = await loadCampaign();
  const autumn = await campaign.read(planKey(game.selection));
  for (const { season } of game.rules.seasons) {
    for (const item of Object.keys(game.rules.prices) as (keyof typeof game.rules.prices)[]) {
      plan = answer({ ...game.selection, season, owned: [item] });
      await campaign.read(planKey(plan));
    }
  }
  const { futurePanel } = yearFrame(campaign, game, undefined, open, launch);
  render(futurePanel);
  click('Start my first year');
  expect(launch.mock.calls[0]![0].plan).toBe(autumn);
});
