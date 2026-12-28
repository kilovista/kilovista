// SPDX-FileCopyrightText: 2026 Kilovista contributors
// SPDX-License-Identifier: Apache-2.0

import assert from 'node:assert/strict';
import test from 'node:test';
import { validateCommitMessage } from './commit-message.mjs';

test('accepts a conventional message', () => {
  const errors = validateCommitMessage('build(repo): add verified gates');

  assert.deepEqual(errors, []);
});

test('rejects an invalid subject', () => {
  const errors = validateCommitMessage('Added some files');

  assert.equal(errors.length, 1);
});

test('limits the subject to 100 characters', () => {
  const subject = 'fix: ' + 'x'.repeat(95);
  assert.deepEqual(validateCommitMessage(subject), []);
  assert.equal(validateCommitMessage(subject + 'x').length, 1);
});
