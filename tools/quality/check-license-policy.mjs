// SPDX-FileCopyrightText: 2026 Kilovista contributors
// SPDX-License-Identifier: Apache-2.0

import process from 'node:process';
import { checkLicensePolicy } from './license-policy.mjs';

const errors = await checkLicensePolicy(process.cwd());
for (const error of errors) {
  console.error(error);
}

if (errors.length > 0) {
  process.exitCode = 1;
}
