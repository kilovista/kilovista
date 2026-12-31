// SPDX-FileCopyrightText: 2026 Kilovista contributors
// SPDX-License-Identifier: Apache-2.0

import { expect, it, vi } from 'vitest';
import { cachedReads } from './reads';

type Load = (key: string, signal: AbortSignal) => Promise<{ id: string }>;

function deferredPlan() {
  let resolve!: (value: { id: string }) => void;
  const promise = new Promise<{ id: string }>((ready) => {
    resolve = ready;
  });
  return { resolve, promise };
}

it('keeps a shared plan alive while a second subscriber is still active', async () => {
  const request = deferredPlan();
  const load = vi.fn<Load>(() => request.promise);
  const plans = cachedReads(load);
  const subscriber = new AbortController();
  const first = plans.read('a', subscriber.signal);
  const second = plans.read('a');
  subscriber.abort();
  expect(load).toHaveBeenCalledOnce();
  expect(load.mock.calls[0]?.[1].aborted).toBe(false);
  request.resolve({ id: 'a' });
  await expect(first).rejects.toMatchObject({ name: 'AbortError' });
  expect(await second).toBe(plans.cached('a'));
});

it('cancels the last read and never lets a late reply replace a new request', async () => {
  const original = deferredPlan();
  const load = vi.fn<Load>(async () => ({ id: 'new' })).mockReturnValueOnce(original.promise);
  const plans = cachedReads(load);
  const subscriber = new AbortController();
  const old = plans.read('a', subscriber.signal);
  subscriber.abort();
  expect(load.mock.calls[0]?.[1].aborted).toBe(true);
  await expect(plans.read('a', subscriber.signal)).rejects.toMatchObject({ name: 'AbortError' });
  const replacement = await plans.read('a');
  original.resolve({ id: 'old' });
  await expect(old).rejects.toMatchObject({ name: 'AbortError' });
  expect(await plans.read('a')).toBe(replacement);
  expect(load).toHaveBeenCalledTimes(2);
});

it('keeps the first season and recently read plans under the entry limit', async () => {
  const plans = cachedReads(async (id) => ({ id }), '0');
  for (let id = 0; id < 32; id++) {
    await plans.read(String(id));
  }
  await plans.read('1');
  await plans.read('32');
  expect(plans.cached('0')).toEqual({ id: '0' });
  expect(plans.cached('1')).toEqual({ id: '1' });
  expect(plans.cached('2')).toBeUndefined();
});
