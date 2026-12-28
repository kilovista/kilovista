// SPDX-FileCopyrightText: 2026 Kilovista contributors
// SPDX-License-Identifier: Apache-2.0
// @vitest-environment node

import type { Browser, Page } from 'playwright-core';
import { describe, expect, test, vi } from 'vitest';
import { launchBrowser, withPage } from './browser';

test('reports an unknown browser before opening a connection', () => {
  vi.stubEnv('VITE_KILOVISTA_BROWSER', 'unknown');
  try {
    expect(() => launchBrowser()).toThrow(
      'VITE_KILOVISTA_BROWSER must be chrome or firefox, received unknown',
    );
  } finally {
    vi.unstubAllEnvs();
  }
});

function fixture() {
  const listeners = new Map<string, (event: never) => void>();
  const innerText = vi.fn<() => Promise<string>>().mockResolvedValue('The page did not load');
  const getByRole = vi.fn<() => { innerText: typeof innerText }>().mockReturnValue({ innerText });
  const page = {
    url: () => 'http://localhost/?world=district',
    getByRole,
    on: vi.fn<(event: string, listener: (value: never) => void) => void>((event, listener) => {
      listeners.set(event, listener);
    }),
  } as unknown as Page;
  const close = vi.fn<() => Promise<void>>().mockResolvedValue(undefined);
  const newPage = vi.fn<() => Promise<Page>>().mockResolvedValue(page);
  const newContext = vi
    .fn<
      () => Promise<{ addInitScript: () => void; newPage: typeof newPage; close: typeof close }>
    >()
    .mockResolvedValue({ addInitScript: vi.fn<() => void>(), newPage, close });
  const browser = { newContext } as unknown as Browser;
  return { browser, page, close, newPage, newContext, innerText, listeners, getByRole };
}

describe('browser failure diagnostics without launching a browser', () => {
  test('uses the requested context and closes it after success', async () => {
    const f = fixture();
    const use = vi.fn<(page: Page) => Promise<void>>().mockResolvedValue(undefined);
    await withPage(f.browser, { locale: 'pl-PL' }, use);
    expect(f.newContext).toHaveBeenCalledWith({ locale: 'pl-PL', timezoneId: 'Europe/Warsaw' });
    expect(use).toHaveBeenCalledWith(f.page);
    expect(f.innerText).not.toHaveBeenCalled();
    expect(f.close).toHaveBeenCalledOnce();
  });

  test('reports the visible failure, address and response while preserving the cause', async () => {
    const f = fixture();
    const cause = new Error('Result heading timed out');
    const failure = withPage(f.browser, {}, async () => {
      f.listeners.get('response')!({
        status: () => 503,
        url: () => 'http://localhost/api/v1/campaign/rules',
      } as never);
      throw cause;
    });
    await expect(failure).rejects.toMatchObject({ cause });
    await expect(failure).rejects.toThrow(
      'Browser URL: http://localhost/?world=district\nMain text:\n' +
        'The page did not load\nRecent browser failures:\n' +
        'HTTP 503 http://localhost/api/v1/campaign/rules',
    );
    expect(f.getByRole).toHaveBeenCalledWith('main');
    expect(f.close).toHaveBeenCalledOnce();
  });

  test('keeps the original failure when the page cannot supply its text', async () => {
    const f = fixture();
    f.innerText.mockRejectedValue(new Error('Page closed'));
    await expect(
      withPage(f.browser, {}, async () => {
        throw new Error('Navigation failed');
      }),
    ).rejects.toThrow('Main text:\n(main text unavailable)');
    expect(f.innerText).toHaveBeenCalledWith({ timeout: 1000 });
    expect(f.close).toHaveBeenCalledOnce();
  });

  test('bounds recent failures and visible text', async () => {
    const f = fixture();
    f.innerText.mockResolvedValue('x'.repeat(4001));
    const failure = withPage(f.browser, {}, async () => {
      for (let i = 0; i < 21; i++) {
        f.listeners.get('pageerror')!({ message: `failure-${i}` } as never);
      }
      throw new Error('Failed');
    });
    await expect(failure).rejects.toThrow(`Main text:\n${'x'.repeat(4000)}\n`);
    await expect(failure).rejects.not.toThrow('failure-0\n');
    await expect(failure).rejects.toThrow('failure-20');
  });

  test('closes the context when opening the page fails', async () => {
    const f = fixture();
    const cause = new Error('Page creation failed');
    f.newPage.mockRejectedValue(cause);
    await expect(withPage(f.browser, {}, vi.fn<(page: Page) => Promise<void>>())).rejects.toBe(
      cause,
    );
    expect(f.close).toHaveBeenCalledOnce();
  });
});
