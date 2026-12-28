// SPDX-FileCopyrightText: 2026 Kilovista contributors
// SPDX-License-Identifier: Apache-2.0
// @vitest-environment node

import type { Browser, Page } from 'playwright-core';
import { afterAll, beforeAll, describe, expect, test } from 'vitest';
import {
  errorsOf,
  launchBrowser,
  webUrl,
  withPage,
  pageWidth,
  primaryCopy,
  termsIn,
} from './browser';
import { routes } from './consistency-manifest';
import { assertShell, assertSkipFocus, initialize, matrix } from './consistency-support';
import en from '../i18n/locales/en/world.json';
import pl from '../i18n/locales/pl/world.json';

describe.runIf(webUrl)('Riverside consistency', () => {
  let browser: Browser;
  beforeAll(async () => {
    browser = await launchBrowser();
  });
  afterAll(async () => {
    await browser?.close();
  });
  test.each(['world=district&unknown=1', 'unknown=1'])(
    'replaces ?%s with Start without trapping Back',
    async (query) => {
      await withPage(browser, {}, async (page) => {
        const previous = 'https://previous.invalid/';
        await page.route(previous, (route) =>
          route.fulfill({ contentType: 'text/html', body: 'Previous' }),
        );
        await page.goto(previous);
        await page.goto(new URL('/?' + query, webUrl).href);
        await page.locator('.start-stage .game-entry').waitFor();
        expect(page.url()).toBe(new URL('/', webUrl).href);
        await page.goBack();
        expect(page.url()).toBe(previous);
      });
    },
  );
  for (const { language, size } of matrix) {
    test.each(routes)(language + ' ' + size.name + ' $name', async ({ query, start }) => {
      await withPage(browser, size, async (page) => {
        const errors = errorsOf(page);
        await initialize(page, language);
        const url = new URL('/' + query, webUrl).href;
        await page.goto(url);
        await page.locator('#world-heading').waitFor();
        expect(page.url()).toBe(url);
        await assertShell(page, ['.kv-brand', '.settings-trigger'], { start });
        expect(termsIn(await primaryCopy(page))).toEqual([]);
        await assertSkipFocus(page);
        expect(errors).toEqual([]);
      });
    });
    test(language + ' ' + size.name + ' tutorial and campaign', async () => {
      await withPage(browser, size, async (page) => {
        const errors = errorsOf(page);
        const copy = language === 'en' ? en : pl;
        await initialize(page, language);
        await page.goto(webUrl!);
        await page.locator('.case-entry').getByText(copy.cases.homeSubtitle).click();
        await checkGame(page, '.tutorial-panel');
        await page.getByRole('button', { name: copy.riverside, exact: true }).click();
        await page.getByRole('button', { name: copy.game.start, exact: true }).click();
        await checkGame(page, '.game-panel[data-phase="plan"]');
        expect(errors).toEqual([]);
      });
    });
  }
});
async function checkGame(page: Page, selector: string) {
  await page.locator(selector).waitFor();
  for (const role of ['banner', 'main'] as const) {
    expect(await page.getByRole(role).count()).toBe(1);
  }
  expect(await page.locator('h1:visible').count()).toBe(1);
  expect(await pageWidth(page)).toBeLessThanOrEqual(page.viewportSize()!.width);
}
