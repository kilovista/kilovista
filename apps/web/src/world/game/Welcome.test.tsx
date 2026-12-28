// SPDX-FileCopyrightText: 2026 Kilovista contributors
// SPDX-License-Identifier: Apache-2.0

import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, afterEach, expect, it, vi } from 'vitest';
import en from '../../i18n/locales/en/world.json';
import { WorldEstate } from '../WorldEstate';
import { firstVisit } from './use-session';
import { answer, rules } from './campaign.test-support';
import { initial } from './world-game';

beforeEach(() => {
  vi.stubGlobal('matchMedia', () => ({
    matches: true,
    addEventListener: vi.fn<() => void>(),
    removeEventListener: vi.fn<() => void>(),
  }));
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null);
});
afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  history.replaceState(null, '', '/');
  localStorage.clear();
});
it('skips the welcome only after it has been shown', () => {
  expect(firstVisit('')).toBe(true);
  localStorage.setItem('kilovista.welcome', 'shown');
  render(<WorldEstate />);
  expect(screen.getByText(en.welcome.how)).toBeVisible();
});
it.each(['?case=eight-cars', '?world=district'])('skips %s', (search) =>
  expect(firstVisit(search)).toBe(false),
);
it('closes the first page without pushing and restores focus on Back', async () => {
  const length = history.length;
  render(<WorldEstate />);
  expect(screen.getByRole('heading', { level: 1 })).toHaveFocus();
  expect(screen.getAllByRole('listitem')).toHaveLength(3);
  expect(localStorage.getItem('kilovista.welcome')).toBeNull();
  fireEvent.keyDown(window, { key: 'Escape' });
  expect(history.length).toBe(length);
  expect(screen.getByText(en.welcome.how)).toHaveFocus();
  expect(localStorage.getItem('kilovista.welcome')).toBe('shown');
  fireEvent.click(screen.getByText(en.welcome.how));
  expect(history.length).toBe(length + 1);
  await act(async () => history.back());
  await waitFor(() => expect(screen.getByText(en.welcome.how)).toHaveFocus());
});
it('leaves through the logo without adding history', () => {
  const length = history.length;
  render(<WorldEstate />);
  fireEvent.click(document.querySelector('.kv-brand')!);
  expect(history.length).toBe(length);
  expect(screen.getByText(en.welcome.how)).toHaveFocus();
  expect(localStorage.getItem('kilovista.welcome')).toBe('shown');
});
it('opens the tutorial over the fallback map', async () => {
  vi.stubGlobal('fetch', vi.fn<typeof fetch>().mockRejectedValue(new Error()));
  render(<WorldEstate />);
  fireEvent.click(screen.getByText(en.welcome.house));
  expect(
    await screen.findByRole('heading', { level: 1, name: en.cases.homeSubtitle }),
  ).toBeVisible();
  expect(screen.getByRole('button', { name: en.riverside })).toBeVisible();
  fireEvent.click(screen.getByRole('link', { name: /Kilovista/ }));
  expect(await screen.findByText(en.welcome.how)).toBeVisible();
  expect(localStorage.getItem('kilovista.welcome')).toBe('shown');
});
it('keeps the year action available for retry and skips the tutorial', async () => {
  vi.stubGlobal(
    'fetch',
    vi
      .fn<typeof fetch>()
      .mockRejectedValueOnce(new Error())
      .mockResolvedValueOnce(Response.json(rules))
      .mockResolvedValueOnce(Response.json(answer(initial(rules)))),
  );
  render(<WorldEstate />);
  fireEvent.click(screen.getByText(en.welcome.year));
  expect(screen.getByRole('button', { name: en.game.loading })).toBeDisabled();
  fireEvent.click(await screen.findByText(en.game.retry));
  expect(await screen.findByText(en.game.play)).toBeVisible();
});
it('ignores a year that finishes loading after Escape at the same address', async () => {
  let finish!: (response: Response) => void;
  const pending = new Promise<Response>((resolve) => {
    finish = resolve;
  });
  const fetchYear = vi
    .fn<typeof fetch>()
    .mockResolvedValueOnce(Response.json(rules))
    .mockReturnValueOnce(pending);
  vi.stubGlobal('fetch', fetchYear);
  render(<WorldEstate />);
  fireEvent.click(screen.getByText(en.welcome.year));
  await waitFor(() => expect(fetchYear).toHaveBeenCalledTimes(2));
  fireEvent.keyDown(window, { key: 'Escape' });
  finish(Response.json(answer(initial(rules))));
  expect(await screen.findByText(en.game.start)).toBeEnabled();
  expect(screen.getByText(en.welcome.how)).toHaveFocus();
});
it('remembers dismissal in memory without storage', () => {
  vi.stubGlobal('localStorage', undefined);
  const page = render(<WorldEstate />);
  expect(screen.getByText(en.welcome.line)).toBeVisible();
  fireEvent.keyDown(window, { key: 'Escape' });
  page.unmount();
  render(<WorldEstate />);
  expect(screen.getByText(en.welcome.how)).toBeVisible();
});
