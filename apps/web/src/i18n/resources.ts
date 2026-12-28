// SPDX-FileCopyrightText: 2026 Kilovista contributors
// SPDX-License-Identifier: Apache-2.0

import enOutcome from './locales/en/outcome.json';
import plOutcome from './locales/pl/outcome.json';
import enNurse from './locales/en/nurse.json';
import enBakery from './locales/en/bakery.json';
import enRoof from './locales/en/roof.json';
import plNurse from './locales/pl/nurse.json';
import plBakery from './locales/pl/bakery.json';
import plRoof from './locales/pl/roof.json';
import enWorld from './locales/en/world.json';
import enCommon from './locales/en/common.json';
import enShell from './locales/en/shell.json';
import plWorld from './locales/pl/world.json';
import plCommon from './locales/pl/common.json';
import plShell from './locales/pl/shell.json';

export const defaultNamespace = 'common';
export const resources = {
  en: {
    world: {
      ...enWorld,
      outcome: enOutcome,
      cases: { ...enWorld.cases, roof: enRoof, bakery: enBakery, nurse: enNurse },
    },
    common: enCommon,
    shell: enShell,
  },
  pl: {
    world: {
      ...plWorld,
      outcome: plOutcome,
      cases: { ...plWorld.cases, roof: plRoof, bakery: plBakery, nurse: plNurse },
    },
    common: plCommon,
    shell: plShell,
  },
} as const;
