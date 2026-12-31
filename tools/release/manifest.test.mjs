// SPDX-FileCopyrightText: 2026 Kilovista contributors
// SPDX-License-Identifier: Apache-2.0

import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { pinImages } from './manifest.mjs';

const compose = await readFile(new URL('../../compose.yaml', import.meta.url), 'utf8');
const digests = ['1', '2', '3'].map((digit) => 'sha256:' + digit.repeat(64));

test('the release manifest pins the exact registry digest for each component', () => {
  const result = pinImages(compose, 'Owner/Repo', digests);
  assert.ok(result.includes('ghcr.io/owner/repo/server@' + digests[0]));
  assert.ok(result.includes('ghcr.io/owner/repo/worker@' + digests[1]));
  assert.ok(result.includes('ghcr.io/owner/repo/web@' + digests[2]));
  assert.equal(result.includes(':latest'), false);
  assert.ok(result.includes('postgres:18-alpine@sha256:'));
});

test('release generation fails on a missing digest, ambiguous component or floating image', () => {
  const repo = 'kilovista/kilovista';
  assert.throws(() => pinImages(compose, repo, digests.slice(1)), /web/);
  assert.throws(() => pinImages(compose + compose, repo, digests), /server/);
  assert.throws(() => pinImages(compose + '  image: example:latest\n', repo, digests), /immutable/);
  assert.throws(() => pinImages(compose, 'a/b/c', digests), /repository/);
});
