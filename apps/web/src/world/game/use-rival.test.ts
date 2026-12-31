// SPDX-FileCopyrightText: 2026 Kilovista contributors
// SPDX-License-Identifier: Apache-2.0

import { act, renderHook } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { useAvailability, useRival } from './use-rival';
import { startTrial } from './finale-state';
import { finishedYear } from './finished-year.test-support';

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

it('pauses availability checks in the background and ignores late replies', async () => {
  vi.useFakeTimers();
  const hidden = vi.spyOn(document, 'hidden', 'get').mockReturnValue(false);
  let deliver: (response: Response) => void = () => {};
  const request = vi
    .fn<typeof fetch>()
    .mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          deliver = resolve;
        }),
    )
    .mockImplementation(async () => Response.json({ available: false }));
  vi.stubGlobal('fetch', request);
  const hook = renderHook(() => useAvailability());
  await act(() => vi.advanceTimersByTimeAsync(15000).then(() => undefined));
  expect(request).toHaveBeenCalledOnce();
  hidden.mockReturnValue(true);
  document.dispatchEvent(new Event('visibilitychange'));
  expect(request.mock.calls[0]?.[1]?.signal?.aborted).toBe(true);
  await act(() => vi.advanceTimersByTimeAsync(30000).then(() => undefined));
  expect(request).toHaveBeenCalledOnce();
  hidden.mockReturnValue(false);
  await act(async () => {
    document.dispatchEvent(new Event('visibilitychange'));
  });
  expect(hook.result.current).toBe(false);
  await act(async () => {
    deliver(Response.json({ available: true }));
  });
  expect(hook.result.current).toBe(false);
  hook.unmount();
  expect(request.mock.calls[1]?.[1]?.signal?.aborted).toBe(true);
});

it('honours the admission retry delay, keeps the same key and stops on unmount', async () => {
  vi.useFakeTimers();
  const transport = vi.fn<typeof fetch>(async () =>
    Response.json(
      { code: 'campaign-rival-busy' },
      {
        status: 503,
        headers: { 'Retry-After': '10' },
      },
    ),
  );
  vi.stubGlobal('fetch', transport);
  const hook = renderHook(useRival);
  const game = finishedYear(1);
  await act(async () => {
    hook.result.current.resume({ game, trial: startTrial(game), key: 'same' });
  });
  await act(() => vi.advanceTimersByTimeAsync(9999).then(() => undefined));
  expect(transport).toHaveBeenCalledOnce();
  await act(() => vi.advanceTimersByTimeAsync(1).then(() => undefined));
  expect(
    transport.mock.calls.map(([, options]) => new Headers(options?.headers).get('Idempotency-Key')),
  ).toEqual(['same', 'same']);
  hook.unmount();
  expect(vi.getTimerCount()).toBe(0);
});

it('backs off after an empty stream before reading status again', async () => {
  vi.useFakeTimers();
  const transport = vi.fn<typeof fetch>(async (url, init) => {
    if (init?.method === 'POST') {
      return Response.json({ id: 'job' });
    }
    if (new Request(url).url.endsWith('/progress')) {
      return new Response('');
    }
    return Response.json({ id: 'job', status: 'queued', round: 1, done: 0 });
  });
  vi.stubGlobal('fetch', transport);
  const hook = renderHook(useRival);
  const game = finishedYear(1);
  await act(async () => {
    hook.result.current.resume({ game, trial: startTrial(game), key: 'job' });
  });
  expect(transport).toHaveBeenCalledTimes(3);
  await act(() => vi.advanceTimersByTimeAsync(299).then(() => undefined));
  expect(transport).toHaveBeenCalledTimes(3);
  await act(() => vi.advanceTimersByTimeAsync(1).then(() => undefined));
  expect(transport).toHaveBeenCalledTimes(5);
  hook.unmount();
});
