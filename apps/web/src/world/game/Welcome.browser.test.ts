// SPDX-FileCopyrightText: 2026 Kilovista contributors
// SPDX-License-Identifier: Apache-2.0

// @vitest-environment node
import axe from 'axe-core';
import type { Browser } from 'playwright-core';
import { beforeAll, afterAll, describe, test, expect } from 'vitest';
import { launchBrowser, webUrl, withPage } from '../../integration/browser';
import { initialize } from '../../integration/consistency-support';
import { data } from './tutorial.test-support';
import { answer, rules } from './campaign.test-support';
import { initial } from './world-game';

describe.runIf(webUrl)('Riverside welcome', () => {
  let browser: Browser;
  beforeAll(async () => {
    browser = await launchBrowser();
  });
  afterAll(async () => {
    await browser?.close();
  });
  test.each(['', '?world=district', '?case=eight-cars'])(
    'does not request welcome pictures on returning Start or deep links %s',
    async (search) => {
      await withPage(browser, { firstVisit: !!search }, async (page) => {
        const pictures: string[] = [];
        page.on('request', (request) => {
          if (request.url().includes('/welcome-')) {
            pictures.push(request.url());
          }
        });
        await page.goto(new URL('/' + search, webUrl).href);
        await page.locator('h1').waitFor();
        expect(pictures).toEqual([]);
      });
    },
  );
  for (const language of ['en', 'pl'] as const) {
    test.each([
      [1440, 900],
      [1280, 720],
      [1024, 768],
      [390, 844],
      [375, 667],
    ] as const)(
      language + ' %i by %i',
      async (width, height) => {
        await withPage(browser, { firstVisit: true, viewport: { width, height } }, async (page) => {
          await initialize(page, language);
          let resolve!: () => void;
          const promise = new Promise<void>((done) => {
            resolve = done;
          });
          await page.route('**/welcome-*.webp', async (route) => {
            await promise;
            await route.continue();
          });
          await page.goto(webUrl!, { waitUntil: 'domcontentloaded' });
          const card = page.locator('.welcome');
          await card.waitFor();
          const measure = () =>
            card
              .locator('h1,li,img,button')
              .evaluateAll((nodes) => nodes.map((node) => node.getBoundingClientRect().toJSON()));
          const before = await measure();
          resolve();
          await card.locator('img').evaluateAll(async (images) => {
            await Promise.all(images.map((image) => (image as HTMLImageElement).decode()));
          });
          expect(await measure()).toEqual(before);
          const offsets = await card.evaluate((node) => {
            function centre(element: Element) {
              const { left, width } = element.getBoundingClientRect();
              return left + width / 2;
            }
            const centres = Array.from(node.querySelectorAll('img'), centre);
            return Array.from(node.querySelectorAll('.welcome-next'), (arrow, i) =>
              Math.abs(centre(arrow) - (centres[i]! + centres[i + 1]!) / 2),
            );
          });
          expect(width < 900 || Math.max(...offsets) < 1).toBe(true);
          expect(await card.evaluate((node) => node.scrollWidth - node.clientWidth)).toBe(0);
          expect(await card.evaluate((node) => node.scrollHeight - node.clientHeight)).toBe(0);
          expect(
            await card
              .locator('.game-entry')
              .evaluate((node) => node.getBoundingClientRect().bottom),
          ).toBeLessThanOrEqual(height);
          expect(
            await page.locator('.case-pin,.district-tag,.kv-clock,.kv-breadcrumb').count(),
          ).toBe(0);
        });
      },
      30000,
    );
  }
  test('goes directly to the year on first visit and from Start', async () => {
    await withPage(browser, { firstVisit: true, reducedMotion: 'reduce' }, async (page) => {
      await page.route('**/campaign/rules', (route) => route.fulfill({ json: rules }));
      await page.route('**/campaign/plans/*', (route) =>
        route.fulfill({ json: answer(initial(rules)) }),
      );
      await page.goto(webUrl!);
      await page.locator('.welcome').waitFor();
      await page.addScriptTag({ content: axe.source });
      const violations = await page.evaluate(async () => {
        const results = await (
          window as Window & typeof globalThis & { axe: typeof axe }
        ).axe.run();
        return results.violations.map((v) => [v.id, v.nodes.map((n) => n.target)]);
      });
      expect(violations).toEqual([]);
      await page.locator('.welcome footer button').click();
      const plan = page.locator('.game-panel[data-phase=plan]');
      await plan.waitFor();
      await page.goBack();
      await page.locator('.case-menu .game-entry').click();
      expect(await page.locator('.tutorial-panel').count()).toBe(0);
      await plan.waitFor();
    });
  }, 30000);
  test.each(['first', 'reopened'])(
    'traverses the %s welcome',
    async (mode) => {
      await withPage(browser, { firstVisit: true }, async (page) => {
        await page.route('**/campaign/tutorial', (route) => route.fulfill({ json: data }));
        await page.route('**/campaign/rules', (route) => route.fulfill({ json: rules }));
        await page.route('**/campaign/plans/*', (route) =>
          route.fulfill({ json: answer(initial(rules)) }),
        );
        await page.goto(webUrl!);
        const help = page.locator('.how');
        const welcome = page.locator('.welcome');
        await welcome.waitFor();
        if (mode === 'reopened') {
          await page.keyboard.press('Escape');
          await help.click();
          await page.goBack();
          await help.waitFor();
          await page.goForward();
          await welcome.waitFor();
          await page.keyboard.press('Escape');
          await help.click();
        }
        await welcome.locator('.game-entry').click();
        await page.locator('.tutorial-panel input').waitFor();
        await page.goBack();
        await help.waitFor();
        await page.goForward();
        await page.locator('.tutorial-panel input').waitFor();
        await page.goBack();
        await help.click();
        await welcome.locator('footer button').last().click();
        await help.waitFor();
        expect(await help.evaluate((node) => node === document.activeElement)).toBe(true);
        await help.click();
        await welcome.locator('footer button').first().click();
        await page.locator('.game-panel[data-phase=plan]').waitFor();
        await page.goBack();
        await help.waitFor();
        await page.goForward();
        await page.locator('.game-panel[data-phase=plan]').waitFor();
      });
    },
    40000,
  );
});
