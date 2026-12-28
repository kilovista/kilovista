// SPDX-FileCopyrightText: 2026 Kilovista contributors
// SPDX-License-Identifier: Apache-2.0
// @vitest-environment node

import type { Page } from 'playwright-core';
import { expect, test } from 'vitest';
import { resources } from '../i18n/resources';
import en from '../i18n/locales/en/world.json';
import pl from '../i18n/locales/pl/world.json';
import { launchBrowser, moveClockOn, picture, playPaused, skip, webUrl, withPage } from './browser';
import { initialize } from './consistency-support';

async function checkTimers(page: Page, width: number, language: 'en' | 'pl') {
  const copy = language === 'en' ? en : pl;
  const controls = page.locator('.game-controls');
  if (width === 390) {
    await controls.locator('summary').click();
  }
  const timers = controls.getByRole('group', { name: copy.timers });
  await timers.scrollIntoViewIfNeeded();
  const buttons = timers.getByRole('button');
  expect(await buttons.count()).toBe(2);
  const label = (await timers.locator('b').boundingBox())!;
  const first = (await buttons.first().boundingBox())!;
  // The label sits beside its choices, or above them where the panel is narrow.
  const gap = Math.max(first.x - label.x - label.width, first.y - label.y - label.height);
  expect(gap).toBeGreaterThanOrEqual(3);
  const action = (await page.locator('.game-panel .game-entry').boundingBox())!;
  expect(action.y + action.height).toBeLessThanOrEqual(width === 390 ? 844 : 768);
  for (const button of await buttons.all()) {
    expect(
      await button.evaluate(
        (node) => node.scrollWidth <= node.clientWidth && node.scrollHeight <= node.clientHeight,
      ),
    ).toBe(true);
  }
  expect(
    await page.locator('.game-panel').evaluate((panel) => {
      const box = panel.getBoundingClientRect();
      // Firefox adds float32 top and height in double precision.
      return box.left >= 0 && box.right <= innerWidth && Math.fround(box.bottom) <= innerHeight;
    }),
  ).toBe(true);
  await picture(page, `timers-${width}-${language}`);
  if (width === 390) {
    await controls.locator('summary').click();
  }
}

test.skipIf(!webUrl)(
  'plays both 12-star years on live plans',
  async () => {
    const browser = await launchBrowser();
    try {
      for (const [language, width] of [
        ['en', 1024],
        ['pl', 1024],
        ['en', 390],
        ['pl', 390],
      ] as const) {
        const capture = language === 'en' && width === 1024;
        const summerSite = width === 390 ? 'B' : 'A';
        const viewport = { width, height: width === 390 ? 844 : 768 };
        await withPage(
          browser,
          { viewport, locale: language, reducedMotion: 'no-preference' },
          async (page) => {
            await initialize(page, language);
            await page.clock.install();
            await page.goto(new URL('/', webUrl).href);
            const copy = language === 'en' ? en : pl;
            const { game } = copy;
            const click = (name: string) => page.getByRole('button', { name, exact: true }).click();
            const buy = (item: string) =>
              page
                .getByRole('tabpanel')
                .getByRole('button', { name: new RegExp(item) })
                .click();
            const shot = async (name: string) => {
              // Let the camera finish moving between the district and the worst site.
              if (capture && !name.endsWith('replay')) {
                await page.clock.runFor(800);
              }
              await picture(page, `year-${name}-${width}-${language}`);
            };
            async function night(full: boolean) {
              if (width === 390) {
                await page.locator('.game-controls summary').click();
              }
              await click(full ? '100%' : '50%');
              if (full) {
                await page.getByText('22–02', { exact: false }).last().click();
              }
            }
            async function choose(season: string) {
              if (season === 'winter') {
                await buy(game.C);
                await night(true);
              }
              if (season === 'spring') {
                if (width === 1024) {
                  await buy(game.I);
                }
                await night(false);
              }
              if (season === 'summer' && width === 390) {
                await buy(game.T);
              }
            }
            async function replay(season: string, record: boolean) {
              if (!capture) {
                await click(game.play);
                return;
              }
              await playPaused(page, game.play);
              if (record) {
                await page.locator('[data-phase=play]').waitFor();
                await moveClockOn(page, 6360);
                await page.locator('.game-chart b').waitFor();
                await shot(season + '-replay');
              }
              await skip(page, game.skip);
            }
            await click(game.start);
            await checkTimers(page, width, language);
            await playPaused(page, game.play);
            await skip(page, game.skip);
            const slider = page.getByRole('slider', { name: game.moment });
            const watchShot = async (stage: string) => {
              await picture(page, `watch-${stage}-${width}-${language}`);
            };
            const peak = await slider.inputValue();
            await page.clock.runFor(900);
            await watchShot('before');
            await click(game.watch);
            await page.clock.runFor(400);
            expect(await slider.inputValue()).not.toBe(peak);
            await watchShot('during');
            await moveClockOn(page, 4100);
            expect(await slider.inputValue()).toBe(peak);
            await watchShot('after');
            await click(game.watch);
            await slider.press('End');
            await moveClockOn(page, 4100);
            expect(await slider.inputValue()).toBe(await slider.getAttribute('max'));
            await slider.click({ position: { x: 1, y: 20 } });
            expect(await slider.inputValue()).toBe(await slider.getAttribute('min'));
            await click(game.watch);
            await click(game.campaign.WINTER);
            await moveClockOn(page, 4100);
            await click(game.end);
            if (!capture) {
              await page.emulateMedia({ reducedMotion: 'reduce' });
            }
            await click(game.start);
            await buy(game.B);
            await page.locator('#tab-B').click();
            await buy(game.T);
            for (const season of ['autumn', 'winter', 'spring', 'summer']) {
              await choose(season);
              const record = capture && (season === 'spring' || season === 'summer');
              await page.locator('.game-panel[aria-busy=false]').waitFor();
              if (record) {
                await shot(season + '-plan');
              }
              await replay(season, record);
              await page.locator('[data-phase=result]').waitFor();
              expect(await page.locator('.outcome-row[data-state=ok]').count()).toBe(3);
              expect(await page.locator('.outcome-verdict h2 > span').innerText()).toBe('★★★');
              expect(
                await page.getByRole('button', { name: game.watch, exact: true }).count(),
              ).toBe(Number(capture));
              if (record) {
                await shot(season + '-result');
              }
              await slider.press('Home');
              expect(await slider.inputValue()).toBe(await slider.getAttribute('min'));
              const { WINTER, SPRING, SUMMER, seeYear } = game.campaign;
              await click(
                { autumn: WINTER, winter: SPRING, spring: SUMMER, summer: seeYear }[season]!,
              );
            }
            await page.locator('[data-phase=final]').waitFor();
            expect(await page.locator('.outcome-verdict h2 > span').innerText()).toBe(
              language === 'en' ? '12 of 12 ★' : '12 z 12 ★',
            );
            expect(await page.locator('.year-tiles [data-state=ok]').count()).toBe(4);
            expect(await page.locator('.game-rounds b').count()).toBe(4);
            expect(await page.locator('.game-rounds small').allTextContents()).toEqual([
              copy.station,
              ...['A', 'A', summerSite].map((site) =>
                copy.transformerName.replace('{{estate}}', site),
              ),
            ]);
            expect(
              await page.evaluate(() => document.documentElement.scrollHeight),
            ).toBeLessThanOrEqual(viewport.height);
            const body = page.locator('.game-body');
            expect(await body.evaluate((node) => node.scrollWidth <= node.clientWidth)).toBe(true);
            await shot('summary');
            expect(
              await page.locator('.campaign-panel').getByRole('button').allInnerTexts(),
            ).toEqual([copy.future.title, resources[language].world.outcome.replay, game.end]);
            await page.locator('.outcome-ways').getByRole('button', { name: game.end }).click();
            await page.locator('.case-entry').getByText(copy.cases.homeSubtitle).click();
            await page.getByRole('slider', { name: copy.lesson.strip.start }).waitFor();
          },
        );
      }
    } finally {
      await browser.close();
    }
  },
  600000,
);
