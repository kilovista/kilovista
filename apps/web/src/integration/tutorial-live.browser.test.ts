// SPDX-FileCopyrightText: 2026 Kilovista contributors
// SPDX-License-Identifier: Apache-2.0
// @vitest-environment node

import { expect, test } from 'vitest';
import { resources } from '../i18n/resources';
import en from '../i18n/locales/en/world.json';
import pl from '../i18n/locales/pl/world.json';
import { launchBrowser, playback, webUrl, withPage } from './browser';
import { initialize } from './consistency-support';

test.runIf(playback)(
  'plays the tutorial before autumn',
  async () => {
    const browser = await launchBrowser();
    try {
      for (const language of ['en', 'pl'] as const) {
        for (const width of [1024, 390]) {
          const viewport = { width, height: width === 390 ? 844 : 768 };
          await withPage(
            browser,
            { viewport, locale: language, reducedMotion: 'no-preference' },
            async (page) => {
              await initialize(page, language);
              await page.clock.install();
              await page.goto(new URL('/', webUrl).href);
              const { lesson, game, cases } = language === 'en' ? en : pl;
              const click = (name: string) =>
                page.getByRole('button', { name, exact: true }).click();
              async function shot(stage: string) {
                expect(
                  await page.evaluate(() => document.documentElement.scrollWidth),
                ).toBeLessThanOrEqual(width);
                const button = await page.locator('.tutorial-panel .game-entry').boundingBox();
                expect(button!.y + button!.height).toBeLessThanOrEqual(viewport.height + 1);
                await page.screenshot({
                  path: `../../build/world-game/tutorial-${stage}-${width}-${language}.png`,
                });
              }
              await page.locator('.case-entry').getByText(cases.homeSubtitle).click();
              const input = page.getByRole('slider', { name: lesson.strip.start });
              await input.waitFor();
              await page.locator('.world-canvas[data-covered="false"] canvas').waitFor();
              await input.press('ArrowRight');
              await input.press('ArrowRight');
              await input.press('ArrowRight');
              expect(await input.getAttribute('aria-valuetext')).toBe('22:00');
              await page.clock.runFor(900);
              await shot('plan');
              await page.clock.pauseAt(new Date(await page.evaluate(() => Date.now() + 1500)));
              await click(lesson.action.play);
              await page.locator('[data-phase=play]').waitFor();
              await page.clock.runFor(1700);
              await page.clock.runFor(100);
              const tag = page.locator('.world-house-tag');
              await tag.locator('svg').waitFor();
              expect(await tag.getAttribute('data-tone')).toBe('overload');
              expect(await tag.innerText()).toContain('kW');
              const progress = page.getByRole('progressbar', { name: cases.homeSubtitle });
              expect(Number(await progress.getAttribute('value'))).toBeGreaterThan(0);
              await shot('night');
              await page.clock.runFor(5100);
              await page.clock.resume();
              await page.getByText(lesson.over).waitFor();
              expect(
                await page
                  .locator('.outcome-row')
                  .evaluateAll((rows) => rows.map((row) => row.getAttribute('data-state'))),
              ).toEqual(['no', 'ok', 'ok']);
              expect(await tag.innerText()).toBe(lesson.hud.house);
              await shot('lost');
              const hint = await page.locator('.outcome-hint').innerText();
              await click(resources[language].world.outcome.hour);
              expect(await page.locator('.outcome-hint').innerText()).toBe(hint);
              expect(await input.getAttribute('aria-valuetext')).toBe('22:00');
              await input.press('ArrowRight');
              await input.press('ArrowRight');
              expect(await input.getAttribute('aria-valuetext')).toBe('00:00');
              await page.emulateMedia({ reducedMotion: 'reduce' });
              await click(lesson.action.play);
              await page.getByText(lesson.held).waitFor();
              expect(
                await page
                  .locator('.outcome-row')
                  .evaluateAll((rows) => rows.map((row) => row.getAttribute('data-state'))),
              ).toEqual(['ok', 'ok', 'ok']);
              await shot('won');
              await click(lesson.exit.autumn);
              await page.getByRole('button', { name: game.play }).waitFor();
              await click(game.end);
              await page.locator('.case-entry').getByText(cases.homeSubtitle).waitFor();
              await click(game.start);
              await page.getByRole('button', { name: game.play }).waitFor();
            },
          );
        }
      }
    } finally {
      await browser.close();
    }
  },
  180000,
);
