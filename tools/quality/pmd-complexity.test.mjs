// SPDX-FileCopyrightText: 2026 Kilovista contributors
// SPDX-License-Identifier: Apache-2.0

import assert from 'node:assert/strict';
import test from 'node:test';
import { suppressesComplexity } from './pmd-complexity.mjs';

test('rejects direct and blanket complexity suppressions', () => {
  for (const rule of ['Cyclomatic', 'Cognitive', 'NPath']) {
    assert.ok(suppressesComplexity(`@SuppressWarnings("PMD.${rule}Complexity")`));
  }
  assert.ok(suppressesComplexity('@SuppressWarnings({"other", "PMD"})'));
  assert.ok(suppressesComplexity('void run() {} // NOPMD'));
  assert.ok(!suppressesComplexity('@SuppressWarnings("PMD.SystemPrintln")'));
});
