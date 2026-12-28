// SPDX-FileCopyrightText: 2026 Kilovista contributors
// SPDX-License-Identifier: Apache-2.0

import { writeFile } from 'node:fs/promises';
import path from 'node:path';
import process from 'node:process';
import { expectedReuseToml } from './license-policy.mjs';

await writeFile(path.join(process.cwd(), 'REUSE.toml'), expectedReuseToml());
