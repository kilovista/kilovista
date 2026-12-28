// SPDX-FileCopyrightText: 2026 Kilovista contributors
// SPDX-License-Identifier: Apache-2.0

import { afterEach, describe, expect, test, vi } from 'vitest';
import { initialLanguage, rememberLanguage } from './language';
import { resources } from './resources';

test('keeps estate names together in both languages', () => {
  expect(JSON.stringify(resources)).not.toMatch(
    /(?:Osiedl(?:em|[eau])|Estate) (?:\{\{(?:site|estate)\}\}|[AB]\b)/,
  );
});

const key = 'kilovista.language';
afterEach(() => {
  vi.restoreAllMocks();
  localStorage.removeItem(key);
});

function preferences(languages: string[]) {
  vi.spyOn(navigator, 'languages', 'get').mockReturnValue(languages);
}

describe('language preferences', () => {
  test('saved selection overrides the browser', () => {
    preferences(['pl-PL']);
    rememberLanguage('en');
    expect(initialLanguage()).toBe('en');
  });

  test.each([
    [['pl-PL'], 'pl'],
    [['en-US', 'pl'], 'en'],
    [['de', 'pl-PL', 'en'], 'pl'],
    [['fr'], 'en'],
    [[], 'en'],
  ] as const)('resolves %s to %s', (languages, expected) => {
    preferences([...languages]);
    localStorage.setItem(key, 'invalid');
    expect(initialLanguage()).toBe(expected);
  });

  test('works when browser storage is blocked', () => {
    preferences(['pl']);
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new Error('blocked');
    });
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('blocked');
    });
    expect(initialLanguage()).toBe('pl');
    expect(() => rememberLanguage('pl')).not.toThrow();
  });
});
