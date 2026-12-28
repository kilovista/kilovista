// SPDX-FileCopyrightText: 2026 Kilovista contributors
// SPDX-License-Identifier: Apache-2.0

import { execFileSync } from 'node:child_process';
import { readFile } from 'node:fs/promises';
import path from 'node:path';

const SOURCE_SUFFIXES = [
  '.java',
  '.js',
  '.jsx',
  '.mjs',
  '.ts',
  '.tsx',
  '.css',
  '.kts',
  '.yaml',
  '.yml',
];
const IGNORED_FILES = new Set(['pnpm-lock.yaml']);

export function findOverlongLines(source, maximum = 100) {
  return source.split('\n').flatMap((line, index) => {
    if (line.length <= maximum || /https?:\/\/|@sha256:[0-9a-f]{64}/.test(line)) {
      return [];
    }
    return [{ line: index + 1, length: line.length }];
  });
}

function isSourceFile(file) {
  if (IGNORED_FILES.has(path.basename(file))) {
    return false;
  }

  return (
    path.basename(file) === 'Dockerfile' || SOURCE_SUFFIXES.some((suffix) => file.endsWith(suffix))
  );
}

function collectSourceFiles(root) {
  const output = execFileSync(
    'git',
    ['ls-files', '--cached', '--others', '--exclude-standard', '-z'],
    { cwd: root, encoding: 'utf8' },
  );
  return [...new Set(output.split('\0').filter(Boolean))]
    .filter(isSourceFile)
    .map((file) => path.join(root, file));
}

async function readSource(file) {
  try {
    return await readFile(file, 'utf8');
  } catch (error) {
    if (error.code === 'ENOENT') {
      return '';
    }
    throw error;
  }
}

export async function checkSourceFiles(root) {
  const files = collectSourceFiles(root);
  const violations = [];

  for (const file of files) {
    const source = await readSource(file);
    for (const violation of findOverlongLines(source)) {
      violations.push({ file, ...violation });
    }
  }

  return violations;
}
