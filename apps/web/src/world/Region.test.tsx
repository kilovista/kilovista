// SPDX-FileCopyrightText: 2026 Kilovista contributors
// SPDX-License-Identifier: Apache-2.0

import { act, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, expect, test, vi } from 'vitest';
import { WorldEstate } from './WorldEstate';

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  history.replaceState(null, '', '/');
});

test('switches the whole running house view and keeps animated minutes in 12 h', async () => {
  vi.useFakeTimers();
  vi.stubGlobal('matchMedia', () => ({
    matches: false,
    addEventListener: vi.fn<() => void>(),
    removeEventListener: vi.fn<() => void>(),
  }));
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null);
  localStorage.setItem('kilovista.welcome', 'shown');
  history.replaceState(null, '', '/?world=estate&house=65&night=100');
  const { container } = render(<WorldEstate />);
  const click = (name: string) => fireEvent.click(screen.getByRole('button', { name }));
  const main = screen.getByRole('main');
  expect(main).toHaveTextContent('zł');
  click('Play');
  await act(async () => vi.advanceTimersByTimeAsync(32));
  click('Settings EN');
  click('USD');
  click('12 h');
  expect(main).not.toHaveTextContent(/zł|18:|22:|\{\{/);
  expect(main).toHaveTextContent('$');
  expect(main).toHaveTextContent('All at 10 PM');
  expect(main).toHaveTextContent('Spread 10 PM\u2060–\u20602 AM');
  expect(screen.getByRole('slider', { name: 'Estate timeline' })).toHaveAttribute(
    'aria-valuetext',
    '6:30\u00a0PM',
  );
  await act(async () => vi.advanceTimersByTimeAsync(96));
  const readings = container.querySelectorAll('.kv-clock time,.world-time,[data-minute]');
  expect(readings).toHaveLength(3);
  for (const reading of readings) {
    expect(reading.textContent).toMatch(/^6:3[67]\sPM$/);
  }
});
