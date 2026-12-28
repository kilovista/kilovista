// SPDX-FileCopyrightText: 2026 Kilovista contributors
// SPDX-License-Identifier: Apache-2.0

import { spawnSync } from 'node:child_process';
import process from 'node:process';

const reporting = ['--format', 'json', '--quiet', '--explain'];
const scans = [
  ['dead-code', '--fail-on-findings'],
  ['architecture', '--fail-on-findings'],
  ['health', '--fail-on-findings'],
  ['duplication', '--threshold', '0.001'],
];

for (const scan of scans) {
  const result = spawnSync('fallow', [...scan, ...reporting], { stdio: 'inherit' });
  if (result.error) {
    throw result.error;
  }
  if (result.status !== 0) {
    process.exitCode = Math.max(Number(process.exitCode ?? 0), result.status ?? 2);
  }
}
