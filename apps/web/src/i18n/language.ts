// SPDX-FileCopyrightText: 2026 Kilovista contributors
// SPDX-License-Identifier: Apache-2.0

export type Language = 'en' | 'pl';
const storageKey = 'kilovista.language';

export function initialLanguage(): Language {
  try {
    const saved = localStorage.getItem(storageKey);
    if (saved === 'en' || saved === 'pl') {
      return saved;
    }
  } catch {
    // Browser preferences still work when storage is blocked.
  }
  for (const preference of typeof navigator === 'undefined' ? [] : (navigator.languages ?? [])) {
    const language = preference.toLowerCase().split('-')[0];
    if (language === 'en' || language === 'pl') {
      return language;
    }
  }
  return 'en';
}

export function rememberLanguage(language: Language): void {
  try {
    localStorage.setItem(storageKey, language);
  } catch {
    // The selected language remains active for this page.
  }
}
