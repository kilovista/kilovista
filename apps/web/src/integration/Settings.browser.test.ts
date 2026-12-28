// SPDX-FileCopyrightText: 2026 Kilovista contributors
// SPDX-License-Identifier: Apache-2.0
// @vitest-environment node

import type { Browser, Page } from 'playwright-core';
import { afterAll, beforeAll, describe, expect, test } from 'vitest';
import { launchBrowser, pageWidth, playback, webUrl, withPage } from './browser';
import { initialize } from './consistency-support';

const us = { regionalDefaults: true, timezoneId: 'America/New_York', locale: 'en-US' };
const cases = [
  'eight-cars',
  'before-the-frost',
  'east-west-roof',
  'dearest-quarter-hour',
  'nurse-on-call',
];

async function checkLayout(page: Page, selector: string) {
  await page.locator(selector).first().waitFor();
  await page.evaluate(() => document.fonts.ready);
  expect(await pageWidth(page)).toBe(page.viewportSize()!.width);
  const errors = await page.evaluate(() => {
    const problems: string[] = [];
    for (const group of [
      '.kv-brand,.settings-trigger,.kv-clock,.header-exit,.case-page .kv-title',
      '.case-tag,.bakery-meter,.case-sun,.case-trouble,.bay-tag',
      '.world-ticks span,.world-time,.world-play',
      '.case-rules label',
      '.game-peaks > div',
      '.world-peak,.world-house-summary .world-house-metric',
      '.case-stars > div,.case-status',
      '.outcome-row',
      '.game-moment time',
      '.night-strip,.night-plot',
      '.world-timers button,.world-house-summary dd',
      '.case-entry',
    ]) {
      const nodes = [...document.querySelectorAll<HTMLElement>(group)].filter((n) => n.offsetWidth);
      const boxes = nodes.map((n) => n.getBoundingClientRect());
      nodes.forEach((node, i) => {
        const a = boxes[i]!;
        if (
          a.left < -1 ||
          a.right > innerWidth + 1 ||
          node.scrollWidth > node.clientWidth + 1 ||
          boxes
            .slice(i + 1)
            .some(
              (b) =>
                a.left < b.right - 1 &&
                a.right > b.left + 1 &&
                a.top < b.bottom - 1 &&
                a.bottom > b.top + 1,
            )
        ) {
          problems.push(node.className + ' ' + node.innerText);
        }
      });
    }
    return problems;
  });
  expect(errors).toEqual([]);
}

describe.runIf(webUrl)('Settings', () => {
  let browser: Browser;
  beforeAll(async () => {
    browser = await launchBrowser();
  });
  afterAll(async () => {
    await browser?.close();
  });
  test('keeps the gear in place while the game bundle loads', async () => {
    await withPage(browser, { ...us, firstVisit: true }, async (page) => {
      let resume!: () => void;
      const bundle = new Promise<void>((resolve) => {
        resume = resolve;
      });
      await page.route('**/WorldEstate-*.js', async (route) => {
        await bundle;
        await route.continue();
      });
      const gear = page.locator('.settings-trigger');
      await page.goto(webUrl!, { waitUntil: 'domcontentloaded' });
      await page.getByText('Opening Kilovista…').waitFor();
      const position = await gear.boundingBox();
      expect(await gear.isDisabled()).toBe(true);
      resume();
      await page.locator('.welcome').waitFor();
      expect(await gear.isEnabled()).toBe(true);
      expect(await gear.boundingBox()).toEqual(position);
    });
  });
  test.each([
    [us.timezoneId, 'USD', '12 h', '°F · mi · 120 V'],
    ['Europe/Warsaw', 'PLN', '24 h', '°C · km · 230 V'],
  ] as const)('opens on first visit in %s', async (timezoneId, currency, clock, units) => {
    await withPage(browser, { ...us, timezoneId, firstVisit: true }, async (page) => {
      await page.goto(webUrl!);
      await page.locator('.settings-trigger').click();
      await page.keyboard.press('Tab');
      await page.locator('.welcome').waitFor();
      expect(await page.evaluate(() => document.activeElement?.textContent)).toBe('English');
      expect(await page.locator('.settings-list [aria-pressed=true]').allTextContents()).toEqual([
        'English',
        currency,
        clock,
        units,
      ]);
    });
  });
  test('changes the running clock and handles Escape inside a case', async () => {
    await withPage(browser, us, async (page) => {
      await page.goto(webUrl + '/?world=estate');
      await page.locator('.world-play').click();
      await page.locator('.settings-trigger').click();
      await page.getByText('24 h', { exact: true }).click();
      expect(await page.locator('.world-time').innerText()).toMatch(/^\d\d:\d\d$/);
      expect(await page.locator('.world-play').innerText()).toContain('Pause');
      await page.goto(webUrl + '/?case=eight-cars');
      await page.locator('.case-view').waitFor();
      await page.locator('.settings-trigger').click();
      await page.locator('.settings-list p').click();
      expect(await page.locator('.settings-list').isVisible()).toBe(true);
      expect(await page.evaluate(() => document.activeElement === document.body)).toBe(true);
      await page.keyboard.press('Escape');
      expect(await page.locator('.settings-list').count()).toBe(0);
      expect(await page.locator('.settings-trigger:focus').count()).toBe(1);
      expect(await page.locator('.case-panel').count()).toBe(1);
    });
  });
  for (const language of ['en', 'pl'] as const) {
    test.runIf(playback).each([320, 390, 768, 1280, 1920])(
      language + ' layout at %i',
      async (width) => {
        await withPage(
          browser,
          { ...us, viewport: { width, height: width === 320 ? 568 : 900 } },
          async (page) => {
            await initialize(page, language);
            await page.goto(webUrl!);
            await checkLayout(page, '.case-menu');
            expect(await page.locator('html').getAttribute('data-clock')).toBe('12');
            await page.locator('.case-entry[data-place=house]').click();
            await checkLayout(page, '.tutorial-panel');
            await page.locator('.tutorial-panel .game-entry').click();
            await checkLayout(page, '.night-plot');
            await page.locator('.header-exit').click();
            await page.locator('.case-menu .game-entry').click();
            await checkLayout(page, '.campaign-panel[data-phase=plan]');
            await page.locator('.campaign-panel .game-entry').click();
            await checkLayout(page, '.campaign-panel[data-phase=play]');
            await page.locator('.campaign-panel .game-entry').click();
            await checkLayout(page, '.game-moment');
            for (const id of cases) {
              await page.goto(webUrl + '/?case=' + id);
              await checkLayout(page, '.case-view');
              await page.locator('.case-panel .game-entry').click();
              await checkLayout(page, '.case-panel[data-phase=play]');
              await page.locator('.case-panel .game-entry').click();
              await checkLayout(page, '.case-panel[data-phase=result]');
            }
            await page.goto(webUrl + '/?world=estate&house=65&night=100');
            await checkLayout(page, '.world-house-summary');
          },
        );
      },
      60000,
    );
  }
});
