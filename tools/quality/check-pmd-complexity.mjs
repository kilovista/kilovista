// SPDX-FileCopyrightText: 2026 Kilovista contributors
// SPDX-License-Identifier: Apache-2.0

import { readFile } from 'node:fs/promises';
import process from 'node:process';
import { suppressesComplexity } from './pmd-complexity.mjs';
import { worktreeFiles } from './worktree-files.mjs';

for (const file of worktreeFiles(process.cwd(), true)) {
  if (/\/src\/(main|tools)\/java\//.test(file) && file.endsWith('.java')) {
    if (suppressesComplexity(await readFile(file, 'utf8'))) {
      console.error(`${file}: do not suppress complexity rules.`);
      process.exitCode = 1;
    }
  }
}
