// SPDX-FileCopyrightText: 2026 Kilovista contributors
// SPDX-License-Identifier: Apache-2.0

import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtemp, rm, symlink, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { footprintErrors, trackedFootprint } from './repository-footprint.mjs';

test('counts indexed bytes and symlink contents, ignoring local files', async () => {
  const root = await mkdtemp(path.join(os.tmpdir(), 'kilovista-budget-'));
  try {
    execFileSync('git', ['init', '-q', root]);
    await writeFile(path.join(root, 'source.txt'), 'abc');
    await writeFile(path.join(root, 'local.txt'), 'local data');
    await symlink('source.txt', path.join(root, 'link'));
    execFileSync('git', ['add', 'source.txt', 'link'], { cwd: root });
    const measured = await trackedFootprint(root);
    assert.equal(measured.trackedBytes, 13);
    assert.equal(measured.files, 2);
    await rm(path.join(root, 'link'));
    assert.equal((await trackedFootprint(root)).trackedBytes, 3);
    assert.deepEqual(footprintErrors(measured, { trackedBytes: 13 }), []);
    assert.match(footprintErrors(measured, { trackedBytes: 12 })[0], /exceeds/);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test('rejects indexed flight recordings', async () => {
  const root = await mkdtemp(path.join(os.tmpdir(), 'kilovista-budget-'));
  try {
    execFileSync('git', ['init', '-q', root]);
    await writeFile(path.join(root, 'profile.jfr'), 'raw');
    execFileSync('git', ['add', '.'], { cwd: root });
    const measured = await trackedFootprint(root);
    assert.deepEqual(footprintErrors(measured).sort(), [
      'Raw artifact must stay outside Git: profile.jfr',
    ]);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test('allows up to eight MiB of tracked files', () => {
  const limit = 8 * 1024 ** 2;
  assert.deepEqual(footprintErrors({ trackedBytes: limit, forbidden: [] }), []);
  assert.match(footprintErrors({ trackedBytes: limit + 1, forbidden: [] })[0], /exceeds/);
});

test('rejects source paths differing only by case before the extension', async (t) => {
  const root = await mkdtemp(path.join(os.tmpdir(), 'kilovista-paths-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  execFileSync('git', ['init', '-q', root]);
  await writeFile(path.join(root, 'Years.test.tsx'), '');
  await writeFile(path.join(root, 'years.test.ts'), '');
  execFileSync('git', ['add', '.'], { cwd: root });
  await assert.rejects(trackedFootprint(root), /Years\.test\.tsx.*years\.test\.ts/i);
});
