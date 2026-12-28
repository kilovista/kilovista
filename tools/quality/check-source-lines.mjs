// SPDX-FileCopyrightText: 2026 Kilovista contributors
// SPDX-License-Identifier: Apache-2.0

import process from 'node:process';
import { checkSourceFiles } from './source-lines.mjs';

const violations = await checkSourceFiles(process.cwd());
for (const violation of violations) {
  console.error(
    `${violation.file}:${violation.line} has ${violation.length} characters; maximum is 100.`,
  );
}

if (violations.length > 0) {
  process.exitCode = 1;
}
