// SPDX-FileCopyrightText: 2026 Kilovista contributors
// SPDX-License-Identifier: Apache-2.0

import '@testing-library/jest-dom/vitest';
import { cleanup, configure } from '@testing-library/react';

import { beforeEach, afterEach } from 'vitest';

if (typeof localStorage !== 'undefined') {
  localStorage.setItem('kilovista.currency', 'PLN');
  localStorage.setItem('kilovista.clock', '24');
  localStorage.setItem('kilovista.units', 'metric');
}
const { i18n } = await import('../i18n');
// Allow lazy routes and async content to render under CPU contention.
configure({ asyncUtilTimeout: 3000 });

beforeEach(async () => {
  await i18n.changeLanguage('en');
});

afterEach(async () => {
  cleanup();
  await i18n.changeLanguage('en');
});
