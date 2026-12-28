// SPDX-FileCopyrightText: 2026 Kilovista contributors
// SPDX-License-Identifier: Apache-2.0

import process from 'node:process';
import { footprintErrors, trackedFootprint } from './repository-footprint.mjs';

const footprint = await trackedFootprint(process.cwd());
console.log(`Tracked ${footprint.files} files: ${footprint.trackedBytes} bytes.`);
const errors = footprintErrors(footprint);
for (const error of errors) {
  console.error(error);
}
if (errors.length > 0) {
  process.exitCode = 1;
}
