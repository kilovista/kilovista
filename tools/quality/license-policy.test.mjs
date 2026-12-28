// SPDX-FileCopyrightText: 2026 Kilovista contributors
// SPDX-License-Identifier: Apache-2.0

import assert from 'node:assert/strict';
import test from 'node:test';
import { APACHE, CC_BY, CC0, expectedLicense, validateFileMetadata } from './license-policy.mjs';

test('assigns licenses by repository responsibility', () => {
  assert.equal(expectedLicense('apps/server/engine/build.gradle.kts'), APACHE);
  assert.equal(expectedLicense('validation/schema/result/1.0.0/common.defs.json'), APACHE);
  assert.equal(expectedLicense('docs/server.md'), CC_BY);
  assert.equal(expectedLicense('validation/cases/pv/1.0.0/spa-geometric.json'), CC0);
});

test('accepts matching inline SPDX metadata', () => {
  const source = `// SPDX-FileCopyrightText: 2026 Kilovista contributors
// SPDX-License-Identifier: Apache-2.0
`;

  assert.deepEqual(validateFileMetadata('tools/quality/license-policy.mjs', source), []);
});

test('rejects a source file without inline SPDX metadata', () => {
  const errors = validateFileMetadata(
    'tools/quality/license-policy.mjs',
    'export const value = 1;\n',
  );

  assert.equal(errors.length, 2);
});

test('accepts centrally annotated validation data', () => {
  assert.deepEqual(validateFileMetadata('validation/cases/pv/1.0.0/spa-geometric.json', ''), []);
});

test('covers gallery and social images only directly under docs/images', () => {
  const images = ['estate.webp', 'kilovista.jpg', 'avatar.png'];
  for (const file of images.map((name) => 'docs/images/' + name)) {
    assert.equal(expectedLicense(file), CC_BY);
    assert.deepEqual(validateFileMetadata(file, ''), []);
  }
  for (const file of ['docs/images/nested/estate.jpg', 'docs/images/nested/estate.webp']) {
    assert.equal(validateFileMetadata(file, '').length, 2);
  }
});
