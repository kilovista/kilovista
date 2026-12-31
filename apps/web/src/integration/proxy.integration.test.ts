// SPDX-FileCopyrightText: 2026 Kilovista contributors
// SPDX-License-Identifier: Apache-2.0
// @vitest-environment node

import { expect, test } from 'vitest';
import { createKilovistaClient } from '../api/client';

const web = import.meta.env.VITE_KILOVISTA_WEB_URL;

test.skipIf(!web)(
  'the shell revalidates and compressed, hashed scripts are immutable',
  async () => {
    const page = await fetch(new URL('/', web));
    expect(page.headers.get('cache-control')).toBe('no-cache');
    expect(page.headers.get('content-security-policy')).toContain("frame-ancestors 'none'");
    expect(page.headers.get('x-content-type-options')).toBe('nosniff');
    expect(page.headers.get('referrer-policy')).toBe('no-referrer');
    const script = /src="(\/assets\/[^"]+\.js)"/.exec(await page.text())?.[1];
    expect(script).toBeDefined();
    const response = await fetch(new URL(script ?? '', web), {
      headers: { 'Accept-Encoding': 'gzip' },
    });
    expect(response.headers.get('cache-control')).toContain('immutable');
    expect(response.headers.get('content-encoding')).toBe('gzip');
    expect(await response.text()).toBeTruthy();
    expect((await fetch(new URL('/assets/missing.js', web))).status).toBe(404);
  },
);

test.skipIf(!web)('the proxy flushes the first progress frame before completion', async () => {
  const client = createKilovistaClient(web);
  const plan = { items: [], night: 'half' as const, timers: 'sync' as const };
  const receipt = await client.submitRival(
    {
      seed: 1,
      seasons: [plan, plan, plan, plan],
      finale: plan,
    },
    crypto.randomUUID(),
  );
  try {
    const response = await fetch(new URL(receipt.links.progress, web), {
      signal: AbortSignal.timeout(5000),
    });
    expect(response.headers.get('content-encoding')).toBeNull();
    const reader = response.body?.getReader();
    try {
      expect(new TextDecoder().decode((await reader?.read())?.value)).toContain('event: snapshot');
    } finally {
      await reader?.cancel();
    }
  } finally {
    await client.cancelRival(receipt.id);
  }
});
