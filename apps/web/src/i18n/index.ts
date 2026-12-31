// SPDX-FileCopyrightText: 2026 Kilovista contributors
// SPDX-License-Identifier: Apache-2.0

import { getPreferences, subscribe } from './preferences';
import { schedule } from '../ui/format';
import { createInstance } from 'i18next';
import { initReactI18next } from 'react-i18next';
import { initialLanguage } from './language';
import { defaultNamespace, resources } from './resources';

export const i18n = createInstance();
const hours = schedule();
function updateFormats() {
  Object.assign(hours, schedule());
  if (typeof document !== 'undefined') {
    document.documentElement.dataset.clock = getPreferences().clock;
  }
}
updateFormats();
let clock = getPreferences().clock;
subscribe(() => {
  const next = getPreferences().clock;
  if (next !== clock) {
    clock = next;
    updateFormats();
    i18n.emit('languageChanged', i18n.language);
  }
});

void i18n.use(initReactI18next).init({
  defaultNS: defaultNamespace,
  fallbackLng: 'en',
  initAsync: false,
  interpolation: {
    defaultVariables: hours,
    escapeValue: false,
  },
  lng: initialLanguage(),
  parseMissingKeyHandler: (key) => {
    if (import.meta.env.DEV) {
      throw new Error(`Missing English translation: ${key}`);
    }
    return key;
  },
  resources,
  returnNull: false,
  supportedLngs: ['en', 'pl'],
});

function updateDocument(language: string) {
  if (typeof document === 'undefined') {
    return;
  }
  document.documentElement.lang = language;
  updateFormats();
  document.title = i18n.t('app.documentTitle');
}

i18n.on('languageChanged', updateDocument);
updateDocument(i18n.language);
