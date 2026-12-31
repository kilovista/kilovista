// SPDX-FileCopyrightText: 2026 Kilovista contributors
// SPDX-License-Identifier: Apache-2.0

import { expect, it, vi } from 'vitest';
import { createKilovistaClient } from './client';

async function frames(body: string) {
  const stream = new ReadableStream<Uint8Array>({
    start(controller) {
      // Split CRLF pairs, UTF-8 code points and JSON tokens across reads.
      for (const byte of new TextEncoder().encode(body)) {
        controller.enqueue(Uint8Array.of(byte));
      }
      controller.close();
    },
  });
  const api = createKilovistaClient(location.origin, async () => new Response(stream));
  const events = [];
  for await (const event of api.streamRivalProgress('run')) {
    events.push(event);
  }
  return events;
}

it.each(['\n', '\r', '\r\n'])('parses split progress frames with %j endings', async (eol) => {
  const text = [
    ': heartbeat',
    '',
    'id:run:1',
    'event:ignored',
    'event:snapshot',
    'data:{"name":',
    'data: "Łódź"}',
    '',
    'id: run:2',
    'event: reset',
    'data: {}',
    '',
    'id:run:3',
    'event:unfinished',
    'data: {}',
    '',
  ].join(eol);
  expect(await frames(text)).toEqual([
    { id: 'run:1', event: 'snapshot', data: { name: 'Łódź' } },
    { id: 'run:2', event: 'reset', data: {} },
  ]);
});

it('forwards cancellation to queries and commands', async () => {
  const transport = vi.fn<typeof fetch>(async () => Response.json({}));
  const api = createKilovistaClient(location.origin, transport);
  const { signal } = new AbortController();
  await api.getRivalAvailability(signal);
  await api.cancelRival('abc', signal);
  expect(transport.mock.calls.map(([, init]) => init?.signal === signal)).toEqual([true, true]);
});
