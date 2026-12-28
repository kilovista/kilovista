// SPDX-FileCopyrightText: 2026 Kilovista contributors
// SPDX-License-Identifier: Apache-2.0

import assert from 'node:assert/strict';
import test from 'node:test';
import { mkdtemp, mkdir, writeFile, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { checkTranslations, checkLocaleDirectory } from './i18n-resources.mjs';

const english = { title: 'Hello {{name}}', tries_one: 'One try', tries_other: '{{count}} tries' };
const polish = {
  title: 'Cześć {{name}}',
  tries_one: 'Jedna próba',
  tries_few: '{{count}} próby',
  tries_many: '{{count}} prób',
  tries_other: '{{count}} próby',
};

test('accepts Polish plural categories rather than literal English key parity', () => {
  assert.deepEqual(checkTranslations(english, polish, 'pl'), []);
});

test('rejects missing plurals, empty text, extra keys and damaged interpolation', () => {
  const invalid = { ...polish, title: '{{person}}', tries_few: '', extra: 'text' };
  delete invalid.tries_many;
  const errors = checkTranslations(english, invalid, 'pl');
  assert.equal(errors.length, 4);
  assert.ok(errors.some((e) => e.includes('tries_many')));
  assert.ok(errors.some((e) => e.includes('interpolation')));
});

test('requires the English base language to be complete too', () => {
  assert.ok(checkTranslations(english, { title: '', tries_one: 'One try' }, 'en').length);
});

test('keeps explicit zero forms and detects missing nested text', () => {
  const base = { ...english, tries_zero: 'No tries', section: { caption: 'Details' } };
  const target = { ...polish, tries_zero: 'Brak prób', section: { caption: 'Szczegóły' } };
  assert.deepEqual(checkTranslations(base, target, 'pl'), []);
  assert.equal(checkTranslations(base, { ...target, section: { caption: null } }, 'pl').length, 1);
});

test('rejects missing and unexpected namespaces', async (t) => {
  const root = await mkdtemp(path.join(os.tmpdir(), 'kilovista-i18n-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  await mkdir(path.join(root, 'en'));
  await mkdir(path.join(root, 'pl'));
  await writeFile(path.join(root, 'en', 'common.json'), JSON.stringify(english));
  await writeFile(path.join(root, 'pl', 'extra.json'), '{}');
  assert.deepEqual(await checkLocaleDirectory(root), [
    'pl/extra.json: unexpected namespace',
    'pl/common.json: missing namespace',
  ]);
  await rm(path.join(root, 'pl', 'extra.json'));
  await writeFile(path.join(root, 'pl', 'common.json'), JSON.stringify(polish));
  assert.deepEqual(await checkLocaleDirectory(root), []);
});

test('requires regional formatting', () => {
  for (const literal of ['PLN', 'zł', '€', '$', '°C', '°F', '22:00']) {
    const text = { price: literal };
    assert.deepEqual(checkTranslations(text, text, 'pl'), ['price: use a regional formatter']);
  }
  const ordinary = { word: 'złych dni' };
  assert.deepEqual(checkTranslations(ordinary, ordinary, 'pl'), []);
});
