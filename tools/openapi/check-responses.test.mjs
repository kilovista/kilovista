// SPDX-FileCopyrightText: 2026 Kilovista contributors
// SPDX-License-Identifier: Apache-2.0

import assert from 'node:assert/strict';
import { test } from 'node:test';
import { checkBody } from './check-responses.mjs';

test('strict response validation follows references and rejects drift', () => {
  const schema = { $ref: '#/$defs/RivalError' };
  const error = { code: 'campaign-rival-invalid', season: 'WINTER' };
  checkBody(schema, error, 'valid');
  assert.throws(() => checkBody(schema, { code: error.code }, 'missing'), /required/);
  assert.throws(() => checkBody(schema, { ...error, extra: 1 }, 'extra'), /additional/);
  assert.throws(() => checkBody(schema, { ...error, season: 1 }, 'type'), /string/);
  assert.throws(() => checkBody(schema, { ...error, season: 'TYPO' }, 'enum'), /allowed values/);
  assert.throws(() => checkBody({ ...schema, typo: true }, error, 'typo'), /unknown keyword/);
});
