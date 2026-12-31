// SPDX-FileCopyrightText: 2026 Kilovista contributors
// SPDX-License-Identifier: Apache-2.0

import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, expect, test, vi } from 'vitest';
import axe from 'axe-core';
import { i18n } from '../i18n';
import { Settings } from './Settings';

// The language preference must not leak into other tests.
afterEach(() => localStorage.removeItem('kilovista.language'));

test('changes language, document metadata and remembers the selection', async () => {
  render(<Settings />);
  fireEvent.click(screen.getByRole('button', { name: 'Settings EN' }));
  fireEvent.click(screen.getByRole('button', { name: 'Polski' }));
  await waitFor(() => expect(i18n.language).toBe('pl'));
  expect(document.documentElement.lang).toBe('pl');
  expect(document.title).toBe(i18n.getFixedT('pl')('app.documentTitle'));
  expect(localStorage.getItem('kilovista.language')).toBe('pl');
  const trigger = screen.getByRole('button', { name: 'Ustawienia PL' });
  expect(trigger).toHaveAttribute('aria-expanded', 'true');
  const panel = document.getElementById(trigger.getAttribute('aria-controls') ?? '');
  expect(panel).toContainElement(screen.getByRole('button', { name: 'Polski' }));
  expect(screen.getByRole('button', { name: 'Polski' })).toHaveAttribute('aria-pressed', 'true');
  fireEvent.click(screen.getByRole('button', { name: 'English' }));
  await waitFor(() => expect(document.documentElement.lang).toBe('en'));
});

test('Escape returns focus and pointer outside dismisses the list', () => {
  render(<Settings />);
  const trigger = screen.getByRole('button', { name: 'Settings EN' });
  fireEvent.click(trigger);
  screen.getByRole('button', { name: 'Polski' }).focus();
  fireEvent.keyDown(screen.getByRole('button', { name: 'Polski' }), { key: 'Escape' });
  expect(trigger).toHaveFocus();
  expect(trigger).toHaveAttribute('aria-expanded', 'false');
  fireEvent.click(trigger);
  fireEvent.blur(trigger, { relatedTarget: null });
  expect(trigger).toHaveAttribute('aria-expanded', 'true');
  fireEvent.pointerDown(document.body);
  expect(trigger).toHaveAttribute('aria-expanded', 'false');
});

test('keeps focus in the panel during language loading', async () => {
  let complete: (() => void) | undefined;
  const completion = new Promise<void>((resolve) => {
    complete = resolve;
  });
  const changeLanguage = i18n.changeLanguage.bind(i18n);
  const change = vi.spyOn(i18n, 'changeLanguage').mockImplementationOnce(async (next) => {
    const translate = await changeLanguage(next);
    await completion;
    return translate;
  });
  render(<Settings />);
  const trigger = screen.getByRole('button', { name: 'Settings EN' });
  fireEvent.click(trigger);
  const polish = screen.getByRole('button', { name: 'Polski' });
  polish.focus();
  try {
    fireEvent.click(polish);
    expect(i18n.language).toBe('pl');
    expect(document.documentElement.lang).toBe('pl');
    expect(localStorage.getItem('kilovista.language')).toBeNull();
    expect(trigger).toHaveAttribute('aria-expanded', 'true');
    expect(polish).toHaveFocus();
  } finally {
    await act(async () => {
      complete?.();
      await change.mock.results[0]?.value;
    });
    change.mockRestore();
  }
  expect(localStorage.getItem('kilovista.language')).toBe('pl');
});

test('the open list has no automated accessibility violations', async () => {
  const { container } = render(<Settings />);
  fireEvent.click(screen.getByRole('button', { name: 'Settings EN' }));
  expect((await axe.run(container)).violations).toEqual([]);
});

test('saves only the selected keys and keeps the choices across languages', async () => {
  const writes = vi.spyOn(Storage.prototype, 'setItem');
  render(<Settings />);
  const click = (name: string) => fireEvent.click(screen.getByRole('button', { name }));
  click('Settings EN');
  expect(writes).not.toHaveBeenCalled();
  click('EUR');
  click('12 h');
  click('°F · mi · 120 V');
  click('Polski');
  await waitFor(() =>
    expect(writes.mock.calls).toEqual([
      ['kilovista.currency', 'EUR'],
      ['kilovista.clock', '12'],
      ['kilovista.units', 'us'],
      ['kilovista.language', 'pl'],
    ]),
  );
  writes.mockRestore();
  for (const name of ['EUR', '12 h', '°F · mi · 120 V', 'Polski']) {
    expect(screen.getByRole('button', { name, pressed: true })).toBeVisible();
  }
  fireEvent.blur(screen.getByRole('button', { name: 'EUR' }), { relatedTarget: document.body });
  expect(screen.getByRole('button', { name: 'Ustawienia PL' })).toHaveAttribute(
    'aria-expanded',
    'false',
  );
});

test('keeps a blocked choice for this page', () => {
  const write = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
    throw new Error('blocked');
  });
  const { unmount } = render(<Settings />);
  fireEvent.click(screen.getByRole('button', { name: 'Settings EN' }));
  fireEvent.click(screen.getByRole('button', { name: 'USD' }));
  write.mockRestore();
  unmount();
  render(<Settings />);
  fireEvent.click(screen.getByRole('button', { name: 'Settings EN' }));
  expect(screen.getByRole('button', { name: 'USD', pressed: true })).toBeVisible();
  expect(localStorage.getItem('kilovista.currency')).not.toBe('USD');
});
