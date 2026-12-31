// SPDX-FileCopyrightText: 2026 Kilovista contributors
// SPDX-License-Identifier: Apache-2.0

import assert from 'node:assert/strict';
import { get } from 'node:http';

function status(url, host) {
  return new Promise((resolve, reject) => {
    get(url, { headers: { host }, signal: AbortSignal.timeout(5000) }, (response) => {
      response.resume();
      resolve(response.statusCode);
    }).on('error', reject);
  });
}

const web = new URL(process.env.KILOVISTA_WEB_URL ?? 'http://127.0.0.1:4183');
const checks = [new URL('/healthz', web), new URL('/api/v1/campaign/rules', web)];
if (process.env.KILOVISTA_API_BASE_URL) {
  checks.push(new URL('/actuator/health/readiness', process.env.KILOVISTA_API_BASE_URL));
}
for (const url of checks) {
  for (const host of ['localhost:4183', '127.0.0.1', '[::1]:8080']) {
    assert.equal(await status(url, host), 200, url.pathname + ' via ' + host);
  }
  assert.equal(await status(url, 'unrecognized.invalid'), 421, url.pathname);
}

const availability = new URL('/api/v1/campaign/rivals/availability', web);
for (let remaining = 45; remaining >= 0; remaining--) {
  const response = await fetch(availability, { signal: AbortSignal.timeout(5000) });
  assert.equal(response.status, 200);
  if ((await response.json()).available === true) {
    break;
  }
  assert.ok(remaining > 0, 'Rival worker did not join the group');
  await new Promise((resolve) => setTimeout(resolve, 1000));
}
