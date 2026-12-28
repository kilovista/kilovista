// SPDX-FileCopyrightText: 2026 Kilovista contributors
// SPDX-License-Identifier: Apache-2.0
// @vitest-environment node

import outcome from '../../i18n/locales/en/outcome.json';
import { expect, test } from 'vitest';
import { launchBrowser, webUrl, withPage } from '../../integration/browser';
import { restoreYear } from './finished-year.test-support';
import { initialize } from '../../integration/consistency-support';
import english from '../../i18n/locales/en/world.json';

const { future, rival, game } = english;
type Visit = (
  page: import('playwright-core').Page,
  before: number,
  availability: boolean,
) => Promise<void>;
async function run(visit: Visit, simulateOffline = false) {
  const browser = await launchBrowser();
  try {
    await withPage(
      browser,
      { viewport: { width: 1024, height: 768 }, reducedMotion: 'reduce' },
      async (page) => {
        await initialize(page, 'en');
        if (simulateOffline) {
          await page.route('**/rivals/availability', (route) =>
            route.fulfill({ json: { available: false } }),
          );
        }
        await restoreYear(page, 1);
        const click = (name: string) => page.getByRole('button', { name, exact: true }).click();
        await page.getByRole('button', { name: /Insulation/ }).click();
        await click('100%');
        await page.getByRole('tab', { name: 'Estate B' }).click();
        await page.getByRole('button', { name: new RegExp(game.C) }).click();
        const response = page.waitForResponse((r) => r.url().endsWith('/rivals/availability'));
        await click(future.run);
        const score = page.locator('[data-safe]');
        const before = Number(await score.getAttribute('data-safe'));
        await visit(page, before, (await (await response).json()).available);
      },
    );
  } finally {
    await browser.close();
  }
}

test.skipIf(!webUrl)(
  'keeps the result without a worker',
  () =>
    run(async (page, _, available) => {
      expect(available).toBe(false);
      expect(await page.getByRole('button', { name: rival.away }).isDisabled()).toBe(true);
    }, true),
  60000,
);
test.skipIf(!webUrl)(
  'keeps upgrade effects on cancel and after race reload',
  () =>
    run(async (page) => {
      const button = (name: string) => page.getByRole('button', { name, exact: true });
      const effects = async () => {
        await page.locator('.future-effects summary').click();
        const rows = page.locator('.future-effects [aria-busy=false] b');
        await rows.first().waitFor();
        return rows.allTextContents();
      };
      const expected = await effects();
      expect(expected.join()).toMatch(/[+-]\d/);
      for (const reload of [false, true]) {
        await button(rival.challenge).click();
        await button(rival.cancel).waitFor();
        if (reload) {
          await page.reload();
          await page.locator('.future').waitFor();
          await page.goBack();
        } else {
          await button(rival.cancel).click();
        }
        expect(await effects()).toEqual(expected);
      }
      await page.locator('.future-picker').press('Enter');
      await page.getByRole('slider').waitFor();
      await page.goBack();
      await button(outcome.replay).click();
      await button(game.play).waitFor();
      for (let i = 0; i < 3; i++) {
        await page.goForward();
        await button(game.play).waitFor();
        expect(await page.locator('.future').count()).toBe(0);
      }
    }),
  60000,
);
test.skipIf(!webUrl)(
  'buys the suggested insulation and improves the same year',
  () =>
    run(async (page, before) => {
      const click = (name: string) => page.getByRole('button', { name, exact: true }).click();
      const score = page.locator('[data-safe]');
      await click(rival.challenge);
      await page.getByRole('heading', { name: rival.play }).waitFor();
      await page.reload();
      const sentence = page.locator('.outcome-hint');
      await sentence.waitFor({ timeout: 150000 });
      expect(await sentence.innerText()).toContain('Insulating Estate B saves 175 winter nights.');
      expect(
        await page.locator('.outcome-verdict h2').evaluate((el) => document.activeElement === el),
      ).toBe(true);
      for (const viewport of [
        { width: 1440, height: 900 },
        { width: 1024, height: 768 },
        { width: 390, height: 844 },
      ]) {
        await page.setViewportSize(viewport);
        const box = await page.locator('.future .game-entry').boundingBox();
        expect(box!.y + box!.height).toBeLessThanOrEqual(viewport.height + 1);

        expect(
          await page
            .locator('.future .game-body')
            .evaluate((el) => el.scrollHeight - el.clientHeight),
        ).toBe(0);
      }
      await click(rival.try);
      const card = page.locator('.game-shop button[data-advice=true]');
      expect(await card.getAttribute('aria-pressed')).toBe('false');
      await card.click();
      await click(future.run);
      expect(Number(await score.getAttribute('data-safe'))).toBeGreaterThan(before);
    }),
  190000,
);

test.skipIf(!webUrl)(
  'follows all five changes from the third year',
  async () => {
    const browser = await launchBrowser();
    try {
      await withPage(
        browser,
        { viewport: { width: 1024, height: 768 }, reducedMotion: 'reduce' },
        async (page) => {
          await initialize(page, 'en');
          await restoreYear(page, 3);
          const play = () => page.locator('.future .game-entry').click();
          await play();
          await page.getByRole('button', { name: rival.challenge }).click();
          await page.getByRole('button', { name: rival.tryAll }).click({ timeout: 60000 });
          const progress = page.locator('.future .game-turn');
          await progress.filter({ hasText: '0 / 5' }).waitFor();
          const marked = page.locator('.game-shop button[data-advice=true]');
          await marked.first().click();
          await marked.first().click();
          await progress.filter({ hasText: '2 / 5' }).waitFor();
          expect(await page.locator('[role=tab][data-mark=true]').count()).toBe(1);
          await page.locator('[role=tab][data-mark=true]').click();
          await marked.click();
          for (const group of await page.locator('fieldset').all()) {
            await group.locator('button[aria-pressed=false]').click();
          }
          await progress.filter({ hasText: '5 / 5' }).waitFor();
          expect(await page.locator('.future [data-advice=true]').count()).toBe(0);
          await play();
          expect(await page.locator('[data-safe]').getAttribute('data-safe')).toBe('998');
        },
      );
    } finally {
      await browser.close();
    }
  },
  100000,
);

test.skipIf(!webUrl)(
  'sends all four seasons and the drawn seed to the rival',
  async () => {
    const browser = await launchBrowser();
    try {
      await withPage(
        browser,
        { viewport: { width: 1024, height: 768 }, reducedMotion: 'reduce' },
        async (page) => {
          await initialize(page, 'en');
          const draw = Math.random();
          await page.addInitScript((value) => {
            Math.random = () => value;
          }, draw);
          await page.goto(webUrl);
          const click = (name: string) => page.getByRole('button', { name, exact: true }).click();
          await click(game.start);
          for (const item of [game.C, game.B, game.T, game.I]) {
            await page.getByRole('tab', { name: 'Estate A' }).click();
            await page.locator('.game-shop button').filter({ hasText: item }).click();
            await click(game.play);
            await page.locator('.game-panel[data-phase="result"] .game-entry').click();
          }
          await click(future.title);
          await click(future.run);
          const request = page.waitForRequest('**/campaign/rivals');
          await click(rival.challenge);
          expect((await request).postDataJSON()).toMatchObject({
            seed: 1 + Math.floor(draw * 2147483647),
            seasons: [
              { items: ['CA'] },
              { items: ['CA', 'BA'] },
              { items: ['CA', 'BA', 'TA'] },
              { items: ['CA', 'BA', 'TA', 'IA'] },
            ],
          });
        },
      );
    } finally {
      await browser.close();
    }
  },
  60000,
);

test.skipIf(!webUrl)(
  'restores the result before reporting failure on reload',
  () =>
    run(async (page, before) => {
      const button = (name: string) => page.getByRole('button', { name, exact: true });
      await page.route('**/campaign/rivals', (route) =>
        route.fulfill({ status: 202, json: { id: 'immediate' } }),
      );
      const initial = page.waitForResponse('**/rivals/immediate');
      let reload = false;
      await page.route('**/rivals/immediate', (route) =>
        reload ? route.fulfill({ json: { failure: 'fixture' } }) : route.fulfill({ status: 503 }),
      );
      await button(rival.challenge).click();
      await button(rival.cancel).waitFor();
      expect((await initial).status()).toBe(503);
      reload = true;
      await page.reload();
      await page.getByText(rival.failed).waitFor();
      expect(Number(await page.locator('[data-safe]').getAttribute('data-safe'))).toBe(before);
      await button(future.change).click();
      await button(future.run).waitFor();
    }),
  60000,
);

test.skipIf(!webUrl)(
  'opens purchases once after returning and going Forward',
  () =>
    run(async (page) => {
      const button = (name: string) => page.getByRole('button', { name, exact: true });
      await button(rival.challenge).click();
      await button(rival.back).click({ timeout: 150000 });
      await button(future.change).waitFor();
      await page.goForward();
      await button(rival.challenge).click();
      await button(rival.try).click({ timeout: 150000 });
      await button(future.run).waitFor();
      expect(await page.evaluate(() => history.state.stage)).toBe('plan');
      await button(future.run).click();
      await button(rival.challenge).click();
      await button(rival.back).click({ timeout: 150000 });
      await button(future.change).waitFor();
      await page.goForward();
      await button(future.change).click();
      await button(future.run).waitFor();
      expect(await page.evaluate(() => history.state.stage)).toBe('plan');
      await page.goBack();
      await button(future.title).waitFor();
    }),
  190000,
);
