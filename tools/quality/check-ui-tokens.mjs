// SPDX-FileCopyrightText: 2026 Kilovista contributors
// SPDX-License-Identifier: Apache-2.0

import process from 'node:process';
import { checkUiTokens } from './ui-tokens.mjs';

const issues = await checkUiTokens(process.cwd());
for (const issue of issues) {
  console.error(`${issue.file}:${issue.line}:${issue.column}: ${issue.message}`);
}
if (issues.length > 0) {
  process.exitCode = 1;
}
