// SPDX-FileCopyrightText: 2026 Kilovista contributors
// SPDX-License-Identifier: Apache-2.0

import { execFileSync } from 'node:child_process';
import { lstat, readFile, readlink, writeFile } from 'node:fs/promises';
import path from 'node:path';
import process from 'node:process';
import { fileURLToPath } from 'node:url';
import {
  checkJsonBudget,
  countLines,
  formatJsonBudget,
  ratchetJsonBudget,
} from './json-budget.mjs';

const root = fileURLToPath(new URL('../../', import.meta.url));
const budgetPath = 'tools/quality/json-budget.json';

async function readJsonSource(file) {
  const status = await lstat(file);
  if (status.isSymbolicLink()) {
    return readlink(file);
  }
  return status.isFile() ? readFile(file, 'utf8') : undefined;
}

async function collectJsonLines() {
  const output = execFileSync(
    'git',
    ['ls-files', '-z', '--cached', '--others', '--exclude-standard', '--', '*.json'],
    { cwd: root, encoding: 'utf8' },
  );
  const files = new Set(output.split('\0').filter(Boolean));
  const fileLines = new Map();
  for (const file of files) {
    const source = await readJsonSource(path.join(root, file)).catch((error) => {
      if (['ENOENT', 'ENOTDIR'].includes(error.code)) {
        return undefined;
      }
      throw error;
    });
    if (source !== undefined) {
      fileLines.set(file, countLines(source));
    }
  }
  return fileLines;
}

function isLineLimit(value) {
  return Number.isSafeInteger(value) && value >= 0;
}

function isAllowlist(value) {
  return (
    value &&
    typeof value === 'object' &&
    !Array.isArray(value) &&
    Object.values(value).every((entry) => isLineLimit(entry?.lines))
  );
}

function parseBudget(source) {
  const budget = JSON.parse(source);
  if (
    !budget ||
    ![budget.totalLines, budget.perFileLines].every(isLineLimit) ||
    !isAllowlist(budget.allowlist)
  ) {
    throw new Error(`${budgetPath} must have an allowlist and nonnegative integer line limits.`);
  }
  return budget;
}

const file = path.join(root, budgetPath);
const original = await readFile(file, 'utf8');
let budget = parseBudget(original);
const fileLines = await collectJsonLines();

if (process.argv.includes('--ratchet')) {
  budget = ratchetJsonBudget(fileLines, budget);
  if (fileLines.has(budgetPath)) {
    // Dropping an entry also shrinks the budget file itself.
    fileLines.set(budgetPath, countLines(formatJsonBudget(budget)));
    budget = ratchetJsonBudget(fileLines, budget);
  }
  const updated = formatJsonBudget(budget);
  if (updated !== original) {
    await writeFile(file, updated);
  }
}

const { totalLines, errors } = checkJsonBudget(fileLines, budget);
for (const error of errors) {
  console.error(error);
}
if (errors.length > 0) {
  process.exitCode = 1;
} else {
  const { allowlist, totalLines: limit } = budget;
  const allowlisted = Object.keys(allowlist).length;
  console.log(
    `JSON total: ${totalLines} lines (budget: ${limit}; ${allowlisted} allowlisted files).`,
  );
}
