// SPDX-FileCopyrightText: 2026 Kilovista contributors
// SPDX-License-Identifier: Apache-2.0

import { checkLocaleDirectory } from './i18n-resources.mjs';

const errors = await checkLocaleDirectory('apps/web/src/i18n/locales');
if (errors.length) {
  console.error(errors.join('\n'));
  process.exitCode = 1;
} else {
  console.log('English and Polish translation resources are complete.');
}
