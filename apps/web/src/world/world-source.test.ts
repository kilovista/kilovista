// SPDX-FileCopyrightText: 2026 Kilovista contributors
// SPDX-License-Identifier: Apache-2.0

import { expect, it, vi } from 'vitest';
import { houseReading, type Scenario } from './world-preview';
import { LiveWorldSource } from './world-source';

const request: Scenario = { timers: 'COORDINATED', nightShare: 0.55, batteryShare: 0.25 };
const series = (value: number) => Array<number>(96).fill(value);
// Small synthetic district with a charging car and a neighbouring home without one.
const estate = {
  transformerRatio: series(0.35),
  feederRatios: [series(0.4)],
  houses: [0, 1].map((id) => ({
    id,
    feeder: 0,
    x: id * 20,
    y: 0,
    hasPv: true,
    baseW: series(500),
    pvW: series(100),
    batteryW: series(0),
    netW: series(id ? 7600 : 400),
    cost: id ? 12.34 : 2,
  })),
  cars: [{ houseId: 1, chargingW: series(7200), ready: true }],
};
const day = {
  estateA: estate,
  estateB: estate,
  substationRatio: series(0.2),
  block: Array.from({ length: 96 }, () => ({
    floorGroupsW: [500, 400, 300],
    heatPumpW: 200,
    pvW: 150,
    chargingW: 100,
    connectionRatio: 0.01,
  })),
  carsTotal: 2,
  carsReady: 2,
  blockReady: true,
  districtCost: 30,
};

it('calls the default fetch without binding it to the world source', async () => {
  vi.stubGlobal('fetch', function (this: unknown) {
    if (this !== undefined && this !== globalThis) {
      throw new TypeError('Illegal invocation');
    }
    return Promise.resolve(Response.json(day));
  });
  try {
    const source = new LiveWorldSource();
    const result = await source.load(request, new AbortController().signal);
    expect(result.substationRatio).toEqual(day.substationRatio);
  } finally {
    vi.unstubAllGlobals();
  }
});

it('reads one day with both estates, house bills, charging and block flows', async () => {
  const transport = vi.fn<typeof fetch>().mockResolvedValue(Response.json(day));
  const source = new LiveWorldSource(transport);
  const { signal } = new AbortController();
  const result = await source.load(request, signal);
  expect(transport).toHaveBeenCalledWith(location.origin + '/api/v1/world/days/55-coordinated-25', {
    method: 'GET',
    signal,
  });
  expect(result.block[0]?.connectionW).toBe(1350);
  for (const run of [result.A, result.B]) {
    expect(run.transformerW[0]).toBe(8000);
    expect(run.demandW[0]).toBe(8200);
    expect(run.houses.map((h) => h.hasCar)).toEqual([false, true]);
    expect(houseReading(run, 1, 40)).toMatchObject({ chargingW: 7200, cost: 12.34 });
    expect(houseReading(run, 0, 40)).toMatchObject({ chargingW: 0, cost: 2 });
  }
  expect(await source.load({ ...request }, signal)).toBe(result);
  expect(transport).toHaveBeenCalledTimes(1);
});

it('evicts the least recently used day after 24 selections', async () => {
  const transport = vi.fn<typeof fetch>().mockImplementation(async () => Response.json(day));
  const source = new LiveWorldSource(transport);
  const read = (index: number) =>
    source.load(
      { ...request, nightShare: (index % 21) / 20, batteryShare: index < 21 ? 0 : 0.25 },
      new AbortController().signal,
    );
  const first = await read(0);
  for (let i = 1; i < 24; i++) {
    await read(i);
  }
  expect(await read(0)).toBe(first);
  await read(24);
  expect(await read(0)).toBe(first);
  await read(1);
  expect(transport).toHaveBeenCalledTimes(26);
});

it('aborts the GET and never caches a late response or incomplete day', async () => {
  const transport = vi
    .fn<typeof fetch>()
    .mockResolvedValueOnce(Response.json(day))
    .mockResolvedValueOnce(Response.json({ ...day, block: [] }))
    .mockResolvedValueOnce(Response.json(day));
  const source = new LiveWorldSource(transport);
  const controller = new AbortController();
  const pending = source.load(request, controller.signal);
  controller.abort();
  expect(transport.mock.calls[0]![1]?.signal?.aborted).toBe(true);
  await expect(pending).rejects.toThrow(/aborted/i);
  const { signal } = new AbortController();
  await expect(source.load(request, signal)).rejects.toThrow('Incomplete district day');
  await expect(source.load(request, signal)).resolves.toMatchObject({ cars: 2 });
  expect(transport).toHaveBeenCalledTimes(3);
});
