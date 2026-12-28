// SPDX-FileCopyrightText: 2026 Kilovista contributors
// SPDX-License-Identifier: Apache-2.0

import { readFile } from 'node:fs/promises';
import process from 'node:process';
import { validateCommitMessage } from './commit-message.mjs';

const argumentsAfterSeparator = process.argv.slice(2).filter((argument) => argument !== '--');
const [messagePath] = argumentsAfterSeparator;
let message;

if (messagePath === '--stdin') {
  message = await new Promise((resolve) => {
    let input = '';
    process.stdin.setEncoding('utf8');
    process.stdin.on('data', (chunk) => {
      input += chunk;
    });
    process.stdin.on('end', () => resolve(input));
  });
} else if (messagePath) {
  message = await readFile(messagePath, 'utf8');
} else {
  console.error('Usage: check-commit-message.mjs <message-file|--stdin>');
  process.exitCode = 2;
  process.exit();
}

const errors = validateCommitMessage(message);
if (errors.length > 0) {
  for (const error of errors) {
    console.error(error);
  }
  process.exitCode = 1;
}
