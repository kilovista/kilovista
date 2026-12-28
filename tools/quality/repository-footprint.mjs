// SPDX-FileCopyrightText: 2026 Kilovista contributors
// SPDX-License-Identifier: Apache-2.0

import { lstat, readlink } from 'node:fs/promises';
import path from 'node:path';
import { worktreeFiles } from './worktree-files.mjs';

const repositoryLimits = { trackedBytes: 8 * 1024 ** 2 };

async function trackedEntry(root, name) {
  const file = path.join(root, name);
  const status = await lstat(file);
  const bytes = status.isSymbolicLink() ? Buffer.byteLength(await readlink(file)) : status.size;
  return { name, bytes };
}

export async function trackedFootprint(root) {
  const names = worktreeFiles(root);
  const entries = await Promise.all(names.map((name) => trackedEntry(root, name)));
  const forbidden = names.filter((name) => name.endsWith('.jfr'));
  return {
    files: entries.length,
    trackedBytes: entries.reduce((sum, entry) => sum + entry.bytes, 0),
    forbidden,
  };
}

export function footprintErrors(footprint, limits = repositoryLimits) {
  const errors = footprint.forbidden.map((name) => `Raw artifact must stay outside Git: ${name}`);
  if (footprint.trackedBytes > limits.trackedBytes) {
    errors.push(`Tracked size ${footprint.trackedBytes} exceeds ${limits.trackedBytes} bytes`);
  }
  return errors;
}
