// SPDX-FileCopyrightText: 2026 Kilovista contributors
// SPDX-License-Identifier: Apache-2.0

import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import process from 'node:process';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

test('the recovery reset requires a reason', () => {
  const script = fileURLToPath(new URL('./validate-progress.mjs', import.meta.url));
  const file = '../../validation/cases/result/1.0.0/valid/progress-event/reset.json';
  const input = readFileSync(new URL(file, import.meta.url), 'utf8');
  const valid = spawnSync(process.execPath, [script], { input });
  assert.equal(valid.status, 0, valid.stderr.toString());
  const invalid = spawnSync(process.execPath, [script], {
    input: JSON.stringify({ ...JSON.parse(input), resetReason: null }),
  });
  assert.match(invalid.stderr.toString(), /resetReason/);
  assert.equal(invalid.status, 1);
});
