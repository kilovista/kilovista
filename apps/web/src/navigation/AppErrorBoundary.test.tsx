// SPDX-FileCopyrightText: 2026 Kilovista contributors
// SPDX-License-Identifier: Apache-2.0

import { render, screen } from '@testing-library/react';
import { expect, it, vi } from 'vitest';
import { i18n } from '../i18n';
import { AppErrorBoundary } from './AppErrorBoundary';
import { EntryRoutes } from './EntryRoutes';

// The shell and its recovery controls must mount even if a world asset cannot load.
vi.mock('../world/data/world-district.json', () => {
  throw new Error('test district unavailable');
});

it.each([
  ['en', 'Reload page', 'Back to start'],
  ['pl', 'Odśwież stronę', 'Powrót do startu'],
])('offers recovery when a lazy screen fails in %s', async (language, reload, home) => {
  await i18n.changeLanguage(language);
  render(
    <AppErrorBoundary>
      <EntryRoutes />
    </AppErrorBoundary>,
    { onCaughtError: () => {} },
  );
  expect(await screen.findByRole('button', { name: reload })).toBeEnabled();
  expect(screen.getByRole('link', { name: home })).toHaveAttribute('href', '/');
  expect(screen.getByRole('alert')).toBeVisible();
});

it('keeps missing keys visible in development', () => {
  expect(() => i18n.options.parseMissingKeyHandler?.('bad-key')).toThrow(
    'Missing English translation',
  );
});
