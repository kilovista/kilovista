// SPDX-FileCopyrightText: 2026 Kilovista contributors
// SPDX-License-Identifier: Apache-2.0

import { fireEvent, render, screen } from '@testing-library/react';
import { expect, it, vi } from 'vitest';
import { Logo } from './HeaderControls';

it('intercepts only ordinary clicks on the Start link', () => {
  const home = vi.fn<() => void>();
  render(<Logo onHome={home} />);
  const logo = screen.getByRole('link', { name: 'Kilovista, back to start' });
  expect(logo).toHaveAttribute('href', '/');
  const prevented: boolean[] = [];
  function observe(event: MouseEvent) {
    prevented.push(event.defaultPrevented);
    event.preventDefault();
  }
  document.addEventListener('click', observe);
  try {
    for (const options of [
      { metaKey: true },
      { ctrlKey: true },
      { shiftKey: true },
      { altKey: true },
      { button: 1 },
      {},
    ]) {
      fireEvent.click(logo, options);
    }
    expect(prevented).toEqual([false, false, false, false, false, true]);
    expect(home).toHaveBeenCalledOnce();
  } finally {
    document.removeEventListener('click', observe);
  }
});
