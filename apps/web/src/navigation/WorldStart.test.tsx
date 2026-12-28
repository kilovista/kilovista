// SPDX-FileCopyrightText: 2026 Kilovista contributors
// SPDX-License-Identifier: Apache-2.0

import { fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { i18n } from '../i18n';
import { UiIcon } from '../ui/UiIcon';
import * as store from '../world/game/year-store';
import { EntryRoutes } from './EntryRoutes';

beforeEach(async () => {
  await i18n.changeLanguage('en');
  localStorage.setItem('kilovista.welcome', 'shown');
  vi.stubGlobal('matchMedia', () => ({
    matches: true,
    addEventListener: vi.fn<MediaQueryList['addEventListener']>(),
    removeEventListener: vi.fn<MediaQueryList['removeEventListener']>(),
  }));
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null);
});

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  history.replaceState(null, '', '/');
  localStorage.removeItem('kilovista.world.hint');
});

test.each([0, 3])('labels the two Start actions with %i saved years', async (count) => {
  vi.spyOn(store, 'years').mockReturnValue(new Array<store.Year>(count));
  render(<EntryRoutes />);
  for (const [name, icon] of [
    [count ? 'My years · 3' : 'My years', 'star'],
    ['How to play', 'info'],
  ] as const) {
    const button = await screen.findByRole('button', { name });
    const expected = render(<UiIcon name={icon} />);
    expect(button.firstElementChild).toEqual(expected.container.firstElementChild);
    expect(button.querySelectorAll('svg')).toHaveLength(1);
  }
});

test('opens Riverside and remembers a dismissed hint on the district deep link', async () => {
  const hint = 'Move the charging levers, press play, then click an estate.';
  const page = render(<EntryRoutes />);
  expect(await screen.findByRole('heading', { name: 'Riverside' })).toBeVisible();
  expect(screen.queryByText(hint)).toBeNull();
  fireEvent.click(
    screen.getByRole('button', { name: 'Free play Try the grid with sliders. No stars.' }),
  );
  expect(screen.getByRole('heading', { name: 'Free play' })).toBeVisible();
  expect(screen.getByRole('button', { name: 'Back to start' })).toBeVisible();
  expect(screen.getByText(hint)).toBeVisible();
  const header = within(screen.getByRole('banner'));
  expect(header.getAllByRole('link')).toHaveLength(2);
  fireEvent.click(screen.getByRole('button', { name: 'Dismiss hint' }));
  expect(screen.queryByText(hint)).toBeNull();
  page.unmount();

  history.replaceState(null, '', '/?world=district');
  render(<EntryRoutes />);
  expect(await screen.findByRole('heading', { name: 'Free play' })).toBeVisible();
  expect(screen.queryByText(hint)).toBeNull();
});

test.each(['A', 'B'])('opens Estate %s with the whole estate selected', async (estate) => {
  history.replaceState(null, '', '/?world=estate' + (estate === 'B' ? '&estate=B' : ''));
  render(<EntryRoutes />);
  expect(await screen.findByRole('heading', { name: 'Estate ' + estate })).toBeVisible();
  expect(screen.getByRole('option', { name: 'Whole estate', selected: true })).toBeVisible();
});

test.each([
  '?case=unknown',
  '?case=eight-cars&night=100',
  '?case=eight-cars&case=eight-cars',
  '?world=estate&extra=1',
  '?world=district&world=estate',
])('replaces unknown address %s', async (search) => {
  localStorage.removeItem('kilovista.welcome');
  history.replaceState(null, '', '/' + search + '#section');
  const length = history.length;
  render(<EntryRoutes />);
  expect(await screen.findByRole('heading', { name: 'Riverside' })).toBeVisible();
  expect(
    screen.getByRole('button', { name: 'Free play Try the grid with sliders. No stars.' }),
  ).toBeVisible();
  expect(location.href).toBe(location.origin + '/');
  expect(history.length).toBe(length);
});
