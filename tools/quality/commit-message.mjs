// SPDX-FileCopyrightText: 2026 Kilovista contributors
// SPDX-License-Identifier: Apache-2.0

const HEADER_PATTERN =
  /^(build|chore|ci|docs|feat|fix|perf|refactor|revert|test)(\([a-z0-9-]+\))?!?: .+$/;

export function validateCommitMessage(message) {
  const normalized = message.replaceAll('\r\n', '\n').trim();
  const [header = ''] = normalized.split('\n', 1);
  const errors = [];

  if (!HEADER_PATTERN.test(header)) {
    errors.push('The subject must use a supported Conventional Commits type.');
  }
  if (header.length > 100) {
    errors.push('The commit subject must not exceed 100 characters.');
  }

  return errors;
}
