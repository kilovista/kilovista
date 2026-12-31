// SPDX-FileCopyrightText: 2026 Kilovista contributors
// SPDX-License-Identifier: Apache-2.0
// @vitest-environment node

import type { Browser } from 'playwright-core';
import { afterAll, beforeAll, describe, expect, test } from 'vitest';
import { errorsOf, launchBrowser, pageWidth, webUrl, withPage } from './browser';
import { textContrast } from './shell-contrast';

const cases = ['en', 'pl'].flatMap((language) =>
  [1440, 1024, 390, 375].map((width) => ({ language, width })),
);

describe.runIf(webUrl)('shared entry shell', () => {
  let browser: Browser;
  beforeAll(async () => {
    browser = await launchBrowser();
  });
  afterAll(async () => {
    await browser?.close();
  });

  test('can reload after a failed district download', async () => {
    await withPage(browser, {}, async (page) => {
      const profiles = '**/profiles-*.js';
      // Block both the preload and the import until the player retries.
      await page.route(profiles, (route) => route.abort());
      await page.goto(webUrl!, { waitUntil: 'domcontentloaded' });
      await page.getByRole('alert').waitFor({ timeout: 5000 });
      const reload = page.getByRole('button', { name: 'Reload page' });
      expect(await reload.isVisible()).toBe(true);
      await page.unroute(profiles);
      await reload.click();
      await page.getByRole('heading', { name: 'Riverside', exact: true }).waitFor();
      expect(await page.getByRole('alert').count()).toBe(0);
    });
  });

  test('settings fit at 320 px and keep keyboard focus until Escape', async () => {
    await withPage(
      browser,
      { viewport: { width: 320, height: 568 }, locale: 'en-US' },
      async (page) => {
        await page.goto(webUrl!);
        const trigger = page.getByRole('button', { name: 'Settings', disabled: false });
        await trigger.press('Enter');
        await page.keyboard.press('Tab');
        expect(await page.evaluate(() => document.activeElement?.textContent)).toBe('English');
        const usd = page.getByRole('button', { name: 'USD' });
        await usd.press('Space');
        expect(await usd.getAttribute('aria-pressed')).toBe('true');
        const panel = page.locator('.settings-list');
        expect(
          await panel.evaluate((el) => {
            const r = el.getBoundingClientRect();
            return (
              r.left >= 0 &&
              r.right <= innerWidth &&
              r.bottom <= innerHeight &&
              el.scrollWidth === el.clientWidth &&
              document.documentElement.scrollWidth === innerWidth &&
              scrollY === 0
            );
          }),
        ).toBe(true);
        await page.keyboard.press('Escape');
        expect(await trigger.evaluate((el) => document.activeElement === el)).toBe(true);
        expect(await trigger.getAttribute('aria-expanded')).toBe('false');
      },
    );
  });

  test('serves the Start page icons and web app manifest', async () => {
    await withPage(browser, {}, async (page) => {
      await page.goto(webUrl!);
      const icons = {
        '/favicon.ico': 'image/x-icon',
        '/favicon.svg': 'image/svg+xml',
        '/apple-touch-icon.png': 'image/png',
      };
      for (const [href, contentType] of Object.entries(icons)) {
        expect(await page.locator(`link[href="${href}"]`).count()).toBe(1);
        const response = await page.request.get(new URL(href, webUrl!).href);
        expect(response.ok()).toBe(true);
        expect(response.headers()['content-type']).toContain(contentType);
      }

      const manifest = '/site.webmanifest';
      expect(await page.locator(`link[rel="manifest"][href="${manifest}"]`).count()).toBe(1);
      const response = await page.request.get(new URL(manifest, webUrl!).href);
      expect(response.ok()).toBe(true);
      expect(response.headers()['content-type']).toContain('application/manifest+json');
      expect(await response.json()).toMatchObject({
        name: 'Kilovista',
        icons: [
          { src: '/icon-192.png', sizes: '192x192', type: 'image/png' },
          { src: '/icon-512.png', sizes: '512x512', type: 'image/png' },
        ],
      });
    });
  });

  test.each(cases)(
    'Start actions remain readable in $language at $width',
    async ({ language, width }) => {
      await withPage(
        browser,
        { viewport: { width, height: width <= 390 ? 812 : 1000 } },
        async (page) => {
          const errors = errorsOf(page);
          const posts: string[] = [];
          page.on('request', (request) => {
            if (request.method() === 'POST') {
              posts.push(request.url());
            }
          });
          await page.addInitScript(
            (value) => localStorage.setItem('kilovista.language', value),
            language,
          );
          await page.goto(webUrl!);
          await page.getByRole('heading', { name: 'Riverside', level: 1 }).waitFor();
          const header = page.getByRole('banner');
          expect(await header.getByRole('link').count()).toBe(2);
          const clock = header.locator('.kv-clock');
          expect(await clock.isVisible()).toBe(width >= 900);
          const aligned = await clock.evaluate((el) => {
            const time = el.querySelector('time')!.getBoundingClientRect();
            const header = el.closest('header')!.getBoundingClientRect();
            return time.top >= header.top && time.bottom <= header.bottom;
          });
          expect(aligned).toBe(true);
          expect(await textContrast(header.locator('.settings-trigger'))).toBeGreaterThanOrEqual(
            4.5,
          );
          const actions = page.locator('.start-stage .game-entry');
          expect(await actions.count()).toBe(1);
          for (const action of await actions.all()) {
            expect((await action.innerText()).trim().length).toBeGreaterThan(0);
            expect((await action.boundingBox())?.height).toBeGreaterThanOrEqual(48);
            expect(await textContrast(action)).toBeGreaterThanOrEqual(4.5);
            await action.hover();
            expect(await textContrast(action)).toBeGreaterThanOrEqual(4.5);
            await page.mouse.move(0, 0);
            await action.focus();
            expect(await action.evaluate((element) => element === document.activeElement)).toBe(
              true,
            );
            expect(await textContrast(action)).toBeGreaterThanOrEqual(4.5);
          }
          expect(await page.getByRole('banner').count()).toBe(1);
          expect(await page.getByRole('main').count()).toBe(1);
          expect(await pageWidth(page)).toBeLessThanOrEqual(width);
          expect(posts).toEqual([]);
          expect(errors).toEqual([]);
        },
      );
    },
  );
});
