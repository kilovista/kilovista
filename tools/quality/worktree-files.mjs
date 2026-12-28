// SPDX-FileCopyrightText: 2026 Kilovista contributors
// SPDX-License-Identifier: Apache-2.0

import { execFileSync } from 'node:child_process';
import path from 'node:path';

export function worktreeFiles(root, includeUntracked = false) {
  function list(...flags) {
    return execFileSync('git', ['ls-files', '-z', ...flags], {
      cwd: root,
      encoding: 'utf8',
      maxBuffer: 10 * 1024 * 1024,
    })
      .split('\0')
      .filter(Boolean);
  }
  const deleted = new Set(list('--deleted'));
  const extra = includeUntracked ? ['--others', '--exclude-standard'] : [];
  const files = list('--cached', ...extra).filter((file) => !deleted.has(file));
  checkPathCase(files);
  return files;
}

function checkPathCase(files) {
  const stems = new Map();
  for (const file of files) {
    const stem = file.slice(0, file.length - path.extname(file).length);
    const key = stem.toLowerCase();
    const previous = stems.get(key);
    if (previous && previous.stem !== stem) {
      throw new Error(`Paths differ only by case before the extension: ${previous.file}, ${file}`);
    }
    stems.set(key, { stem, file });
  }
}
