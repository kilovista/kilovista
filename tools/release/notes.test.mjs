// SPDX-FileCopyrightText: 2026 Kilovista contributors
// SPDX-License-Identifier: Apache-2.0

import assert from 'node:assert/strict';
import test from 'node:test';
import { releaseNotes, staleVersions } from './notes.mjs';

const changelog = `# Changelog

## [1.1.0] - 2027-02-01

### Fixed

- Two

## [1.0.0] - 2027-01-01

### Added

- One
`;

test('takes only the notes of the released version', () => {
  assert.equal(releaseNotes(changelog, '1.1.0'), '### Fixed\n\n- Two');
  assert.equal(releaseNotes(changelog, '1.0.0'), '### Added\n\n- One');
});

test('refuses a version without notes', () => {
  assert.throws(() => releaseNotes(changelog, '1.1'), /no entry for 1\.1\./);
  assert.throws(() => releaseNotes('## [2.0.0] - 2027-03-01\n', '2.0.0'), /no entry/);
});

test('names every file with another version', () => {
  const files = { 'package.json': '{\n  "version": "1.1.0"', gradle: '    version = "1.0.0"' };
  assert.deepEqual(staleVersions(files, '1.1.0'), ['gradle']);
  assert.deepEqual(staleVersions(files, '1.2.0'), ['package.json', 'gradle']);
});
