// SPDX-FileCopyrightText: 2026 Kilovista contributors
// SPDX-License-Identifier: Apache-2.0

import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, resolve } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const generator = resolve(root, 'tools/openapi/generate-client.mjs');

test('OpenAPI includes every implemented route and SSE reset contract', () => {
  const document = JSON.parse(
    readFileSync(resolve(root, 'validation/openapi/1.0.0/openapi.json'), 'utf8'),
  );
  assert.equal(document.openapi, '3.1.1');
  const operations = Object.values(document.paths).flatMap((path) =>
    Object.entries(path)
      .filter(([key]) => ['get', 'post', 'delete'].includes(key))
      .map(([, value]) => value.operationId),
  );
  assert.deepEqual(
    operations.sort((left, right) => left.localeCompare(right)),
    [
      'cancelRival',
      'cancelRivalLegacy',
      'getCampaignFinale',
      'getCampaignFinaleDay',
      'getCampaignFinaleForecast',
      'getCampaignPlan',
      'getCampaignRules',
      'getCampaignTutorial',
      'getCampaignWeather',
      'getCase',
      'getRival',
      'getRivalAdvice',
      'getRivalAvailability',
      'getWorldDay',
      'listCases',
      'streamRivalProgress',
      'submitRival',
    ],
  );
  assert.equal(document.paths['/api/v1/cases'].get.operationId, 'listCases');
  assert.equal(document.paths['/api/v1/cases/{id}'].get.operationId, 'getCase');
  const finale = '/api/v1/campaign/finales/{plan}';
  assert.equal(document.paths[finale].get.operationId, 'getCampaignFinale');
  assert.equal(document.paths[finale + '/days/{number}'].get.operationId, 'getCampaignFinaleDay');
  assert.equal(document.paths[finale + '/forecast'].get.parameters.length, 1);
  const runs = '/api/v1/campaign/rivals/{id}';
  assert.equal(document.paths[runs + '/cancel'].post.operationId, 'cancelRival');
  assert.equal(document.paths[runs].delete.deprecated, true);
  const stream = document.paths['/api/v1/campaign/rivals/{id}/progress'].get;
  assert.equal(stream.parameters[0].name, 'Last-Event-ID');
  assert.deepEqual(stream.responses[200].content['text/event-stream']['x-sse-events'], {
    snapshot: { $ref: '#/components/schemas/ProgressEvent' },
    reset: { $ref: '#/components/schemas/ProgressEvent' },
  });
});

test('generator detects stale output without changing the checked-in client', () => {
  const directory = mkdtempSync(resolve(tmpdir(), 'kilovista-openapi-'));
  const output = resolve(directory, 'client.ts');
  try {
    const generate = spawnSync(process.execPath, [generator, '--output', output], {
      cwd: root,
      encoding: 'utf8',
      timeout: 10_000,
    });
    assert.equal(generate.status, 0, generate.stderr);
    assert.equal(
      readFileSync(output, 'utf8'),
      readFileSync(resolve(root, 'apps/web/src/api/client.ts'), 'utf8'),
    );
    const check = spawnSync(process.execPath, [generator, '--check', '--output', output], {
      cwd: root,
      encoding: 'utf8',
      timeout: 10_000,
    });
    assert.equal(check.status, 0, check.stderr);
    writeFileSync(output, readFileSync(output, 'utf8') + '\n');
    const stale = spawnSync(process.execPath, [generator, '--check', '--output', output], {
      cwd: root,
      encoding: 'utf8',
      timeout: 10_000,
    });
    assert.notEqual(stale.status, 0);
    assert.match(stale.stderr, /stale/);
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
});
