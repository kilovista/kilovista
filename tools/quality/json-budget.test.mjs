// SPDX-FileCopyrightText: 2026 Kilovista contributors
// SPDX-License-Identifier: Apache-2.0

import assert from 'node:assert/strict';
import test from 'node:test';
import {
  checkJsonBudget,
  countLines,
  formatJsonBudget,
  ratchetJsonBudget,
} from './json-budget.mjs';

const budget = {
  allowlist: { 'existing.json': { lines: 2500, reason: 'Existing fixture.' } },
  perFileLines: 2000,
  totalLines: 4500,
};

test('counts newlines and a final line without a newline', () => {
  assert.equal(countLines(''), 0);
  assert.equal(countLines('{}'), 1);
  assert.equal(countLines('{\r\n}'), 2);
  assert.equal(countLines('{\r\n}\n'), 2);
  assert.equal(countLines('\n\n'), 2);
});

test('accepts files and total at their limits', () => {
  const fileLines = new Map([
    ['existing.json', 2500],
    ['new.json', 2000],
  ]);
  assert.deepEqual(checkJsonBudget(fileLines, budget), { totalLines: 4500, errors: [] });
});

test('reports total growth even when every file stays within its limit', () => {
  const fileLines = new Map([
    ['existing.json', 2500],
    ['first.json', 1000],
    ['second.json', 1001],
  ]);
  const { errors } = checkJsonBudget(fileLines, budget);
  assert.equal(errors.length, 1);
  assert.match(errors[0], /JSON total is 4501 lines, above the 4500-line budget/);
  assert.match(errors[0], /Shrink .* build\/ .* checksums/);
});

test('reports non-allowlisted and allowlisted file growth below the total budget', () => {
  const fileLines = new Map([
    ['new.json', 2001],
    ['existing.json', 2501],
  ]);
  const { errors } = checkJsonBudget(fileLines, { ...budget, totalLines: 5000 });
  assert.equal(errors.length, 2);
  assert.match(errors[0], /"new\.json" has 2001 lines, above the 2000-line per-file limit/);
  assert.match(errors[1], /"existing\.json" has 2501 lines, above the 2500-line allowlisted limit/);
  for (const error of errors) {
    assert.match(error, /Shrink it .* build\/ .* recipe with a checksum/);
  }
});

test('reports missing and blank reasons, including for files absent from the checkout', () => {
  const { errors } = checkJsonBudget(new Map([['existing.json', 2500]]), {
    ...budget,
    allowlist: {
      'existing.json': { lines: 2500 },
      'gone.json': { lines: 2500, reason: ' \t ' },
    },
  });
  assert.deepEqual(errors, [
    '"existing.json": Record an allowlist reason in the JSON budget.',
    '"gone.json": Record an allowlist reason in the JSON budget.',
  ]);
});

test('ratchets downward and drops entries at the default limit or absent from the checkout', () => {
  const fileLines = new Map([
    ['existing.json', 2300],
    ['smaller.json', 2000],
    ['new.json', 2100],
  ]);
  const original = {
    ...budget,
    totalLines: 9500,
    allowlist: {
      ...budget.allowlist,
      'smaller.json': { lines: 2200, reason: 'Existing fixture.' },
      'gone.json': { lines: 2300, reason: 'Existing fixture.' },
    },
  };
  assert.deepEqual(ratchetJsonBudget(fileLines, original), {
    ...budget,
    totalLines: 6400,
    allowlist: { 'existing.json': { lines: 2300, reason: 'Existing fixture.' } },
  });
  assert.equal(original.allowlist['existing.json'].lines, 2500);
});

test('never raises the total or an allowlisted limit', () => {
  const fileLines = new Map([
    ['existing.json', 2600],
    ['new.json', 2000],
  ]);
  assert.deepEqual(ratchetJsonBudget(fileLines, budget), budget);
});

test('formats sorted allowlist entries on one line each', () => {
  const unsorted = {
    ...budget,
    allowlist: {
      'z.json': { reason: 'A "quoted" reason.', lines: 3000 },
      'a.json': { lines: 2100, reason: 'Existing fixture.' },
    },
  };
  const source = formatJsonBudget(unsorted);
  assert.deepEqual(JSON.parse(source), unsorted);
  assert.deepEqual(source.split('\n'), [
    '{',
    '  "allowlist": {',
    '    "a.json": { "lines": 2100, "reason": "Existing fixture." },',
    '    "z.json": { "lines": 3000, "reason": "A \\"quoted\\" reason." }',
    '  },',
    '  "perFileLines": 2000,',
    '  "totalLines": 4500',
    '}',
    '',
  ]);
});
