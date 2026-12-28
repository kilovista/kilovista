// SPDX-FileCopyrightText: 2026 Kilovista contributors
// SPDX-License-Identifier: Apache-2.0

// @vitest-environment node
import type { Browser, Page } from 'playwright-core';
import { afterAll, beforeAll, describe, expect, test } from 'vitest';
import { launchBrowser, webUrl, withPage } from '../../integration/browser';
import { initialize } from '../../integration/consistency-support';
import en from '../../i18n/locales/en/world.json';
import roof from '../../i18n/locales/en/roof.json';
import bakery from '../../i18n/locales/en/bakery.json';
import nurse from '../../i18n/locales/en/nurse.json';

const plans = [
  ['eight-cars', [3], 3, en.cases.frost.title],
  ['before-the-frost', [2, 3], null, roof.title],
  ['east-west-roof', [2, 2], null, bakery.title],
  ['dearest-quarter-hour', [2], 4, nurse.title],
  ['nurse-on-call', [2, 2], null, en.cases.title],
] as const;

async function solve(page: Page, [id, indices, start]: (typeof plans)[number]) {
  await page.goto(new URL('/?case=' + id, webUrl).href);
  for (const [i, index] of indices.entries()) {
    await page.locator('.case-rules').nth(i).locator('label').nth(index).click();
  }
  if (start !== null) {
    const slider = page.getByRole('slider');
    await slider.press('Home');
    for (let j = 0; j < start; j++) {
      await slider.press('ArrowRight');
    }
  }
  const action = page.locator('.case-panel .game-entry');
  await action.press('Enter');
  if (id !== 'nurse-on-call') {
    await page.locator('.case-progress').waitFor();
    await action.press('Enter');
  }
  await page.locator('.outcome-verdict[data-won=true]').waitFor();
  return action.innerText();
}

describe.runIf(webUrl)('case outcomes', () => {
  let browser: Browser;
  beforeAll(async () => {
    browser = await launchBrowser();
  });
  afterAll(async () => {
    await browser?.close();
  });
  for (const solved of [false, true]) {
    test(
      'offers the next case or year with other cases solved: ' + solved,
      async () => {
        await withPage(browser, { reducedMotion: 'reduce' }, async (page) => {
          await initialize(page, 'en');
          await page.addInitScript(
            ({ ids, solved }) => {
              for (const id of ids) {
                const key = 'kilovista.cases.' + id;
                if (solved && id !== new URL(location.href).searchParams.get('case')) {
                  localStorage.setItem(key, '3');
                } else {
                  localStorage.removeItem(key);
                }
              }
            },
            { ids: plans.map(([id]) => id), solved },
          );
          for (const plan of plans) {
            expect(await solve(page, plan)).toContain(solved ? en.game.start : plan[3]);
          }
        });
      },
      60000,
    );
  }
  test('keeps all cars reachable with help open and starts replay at the top', async () => {
    await withPage(
      browser,
      { viewport: { width: 390, height: 844 }, reducedMotion: 'reduce' },
      async (page) => {
        await initialize(page, 'en');
        await page.goto(new URL('/?case=eight-cars', webUrl).href);
        const action = page.locator('.case-panel[data-phase=plan] .game-entry');
        await action.press('Enter');
        await page.locator('.case-panel[data-phase=play] .game-entry').press('Enter');
        await page.getByRole('button', { name: 'Change the settings' }).click();
        await page.locator('.case-help').waitFor();
        expect(await page.evaluate(() => document.documentElement.scrollHeight)).toBe(844);
        const help = page.locator('.case-help summary');
        const goals = page.locator('.compact-goals summary');
        await help.click();
        await goals.click();
        await page.evaluate(() => window.scrollTo(0, 0));
        expect(
          await page.locator('.case-window').evaluate((e) => e.clientHeight),
        ).toBeGreaterThanOrEqual(120);
        const visible = await page.locator('.bay-tag').evaluateAll(
          (tags) =>
            tags.filter((tag) => {
              const box = tag.getBoundingClientRect();
              const view = tag.closest('.case-view')!.getBoundingClientRect();
              return box.top >= view.top && box.bottom <= Math.min(view.bottom, innerHeight);
            }).length,
        );
        expect(visible).toBe(8);
        await help.click();
        await goals.click();
        await page.setViewportSize({ width: 390, height: 664 });
        await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
        expect(await page.evaluate(() => window.scrollY)).toBeGreaterThan(0);
        await action.press('Enter');
        await page.locator('.case-progress').waitFor();
        expect(await page.evaluate(() => window.scrollY)).toBe(0);
      },
    );
  }, 30000);
  test('keeps the nurse car and frame clear of the call reading on short phones', async () => {
    await withPage(
      browser,
      { viewport: { width: 390, height: 844 }, reducedMotion: 'reduce' },
      async (page) => {
        await initialize(page, 'pl');
        await page.goto(new URL('/?case=nurse-on-call', webUrl).href);
        await page.locator('.case-panel[data-phase=plan] .game-entry').press('Enter');
        await page.locator('.outcome-verdict').waitFor();
        expect(await page.evaluate(() => document.documentElement.scrollHeight)).toBe(844);
        for (const height of [844, 664]) {
          await page.setViewportSize({ width: 390, height });
          const frame = await page.locator('.nurse-outline').boundingBox();
          const tag = await page.locator('.nurse-battery').boundingBox();
          const scene = await page.locator('.case-window').boundingBox();
          expect(scene!.height).toBeGreaterThanOrEqual(120);
          expect(frame!.x + frame!.width).toBeLessThan(tag!.x);
          expect(frame!.y).toBeGreaterThanOrEqual(scene!.y);
          expect(frame!.y + frame!.height).toBeLessThanOrEqual(scene!.y + scene!.height);
        }
      },
    );
  }, 30000);
});
