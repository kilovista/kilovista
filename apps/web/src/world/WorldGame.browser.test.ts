// SPDX-FileCopyrightText: 2026 Kilovista contributors
// SPDX-License-Identifier: Apache-2.0
// @vitest-environment node

import type { Browser } from 'playwright-core';
import { afterAll, beforeAll, describe, expect, test } from 'vitest';
import {
  moveClockOn,
  errorsOf,
  launchBrowser,
  playPaused,
  skip,
  webUrl,
  withPage,
} from '../integration/browser';
import { initialize } from '../integration/consistency-support';
import polish from '../i18n/locales/pl/world.json';
import english from '../i18n/locales/en/world.json';

describe.skipIf(!webUrl)('Riverside campaign', () => {
  let browser: Browser;
  beforeAll(async () => {
    browser = await launchBrowser();
  });
  afterAll(async () => {
    await browser?.close();
  });
  test('delivers late advice without taking over a chosen tab', async () => {
    await withPage(
      browser,
      { viewport: { width: 390, height: 844 }, reducedMotion: 'reduce' },
      async (page) => {
        await initialize(page, 'en');
        let release!: () => void;
        const gate = new Promise<void>((resolve) => {
          release = resolve;
        });
        await page.route('**/plans/WINTER-half-sync-BA', async (route) => {
          await gate;
          await route.continue();
        });
        await page.goto(new URL('/', webUrl).href);
        const click = (name: string) => page.getByRole('button', { name, exact: true }).click();
        await click(english.game.start);
        await click(english.game.play);
        await page.locator('.season-slot[aria-live=polite][data-pending=true]').waitFor();
        await click(english.game.campaign.WINTER);
        await page.locator('#tab-B').click();
        release();
        const hint = page.locator('.outcome-hint');
        await hint.waitFor();
        expect(await hint.innerText()).toContain('battery for Estate A');
        expect(await page.locator('#tab-B').getAttribute('aria-selected')).toBe('true');
        await page.locator('#tab-A').click();
        await page.locator('[role=tabpanel] [data-advice=true]').click();
        await hint.getByText('done', { exact: true }).waitFor({ state: 'attached' });
      },
    );
  }, 30000);
  test('buys an autumn battery and keeps it through winter', async () => {
    await withPage(
      browser,
      { viewport: { width: 1024, height: 768 }, reducedMotion: 'reduce' },
      async (page) => {
        await initialize(page, 'en');
        const errors = errorsOf(page);
        await page.goto(new URL('/', webUrl).href);
        const canvas = page.locator('.world-canvas[data-covered="false"] canvas');
        const original = await canvas.elementHandle();
        const click = (name: string) => page.getByRole('button', { name, exact: true }).click();
        await click(english.game.start);
        await page
          .getByRole('tabpanel', { name: 'Estate A' })
          .getByRole('button', { name: /battery/ })
          .click();
        await click(english.game.play);
        await page.getByRole('heading', { name: /1 of 3 stars/ }).waitFor();
        await page.getByText(english.game.campaign.cap).waitFor();
        await click(english.game.campaign.WINTER);
        await page.getByRole('heading', { name: /Hardest day/ }).waitFor();
        await page.locator('#tab-A').click();
        expect(await page.getByRole('button', { name: /Owned.*battery/ }).isDisabled()).toBe(true);
        expect(await canvas.evaluate((node, first) => node === first, original)).toBe(true);
        await click(english.game.end);
        await page.getByRole('button', { name: english.game.start }).waitFor();
        expect(errors).toEqual([]);
      },
    );
  });

  for (const [language, width] of [
    ['en', 1024],
    ['pl', 1024],
    ['en', 390],
  ] as const) {
    test(`captures ${language} at ${width}px`, async () => {
      await withPage(
        browser,
        { viewport: { width, height: width === 390 ? 844 : 768 }, reducedMotion: 'no-preference' },
        async (page) => {
          await initialize(page, language);
          await page.clock.install();
          await page.goto(new URL('/', webUrl).href);
          const copy = language === 'en' ? english : polish;
          const click = (name: string) => page.getByRole('button', { name, exact: true }).click();
          const capture = async (name: string) => {
            await page.screenshot({
              path: `../../build/world-game/${name}-${width}-${language}.png`,
            });
          };
          await click(copy.game.start);
          const shop = page.getByRole('tabpanel');
          const buy = (item: string) =>
            shop.getByRole('button', { name: new RegExp(item) }).click();
          const tab = (site: string) => page.locator('#tab-' + site).click();
          await buy(copy.game.B);
          await tab('B');
          await buy(copy.game.T);
          await tab('A');
          await page.waitForFunction(
            () =>
              document.querySelector<HTMLInputElement>('.world-time-track input')?.value === '30',
          );
          const canvas = page.locator('.world-canvas[data-covered="false"] canvas');
          await canvas.waitFor();
          expect(
            await canvas.evaluate((node) => !!(node as HTMLCanvasElement).getContext('webgl2')),
          ).toBe(true);
          expect(await page.locator('.district-projection .game-marker:visible').count()).toBe(0);
          expect(
            await page.locator('.district-projection .game-homes').first().textContent(),
          ).toContain('80');
          await capture('plan');
          if (width === 390 || language === 'pl') {
            return;
          }
          await tab('B');
          await buy(copy.game.T);
          await tab('A');
          await buy(copy.game.C);
          await click('100%');
          await page.locator('.game-panel[aria-busy=false]').waitFor();
          const now = await page.evaluate(() => Date.now());
          await page.clock.pauseAt(new Date(now + 30000));
          await page
            .getByRole('button', { name: copy.game.play })
            .evaluate((node) => (node as HTMLButtonElement).click());
          await page.locator('[data-phase=play]').waitFor();
          await moveClockOn(page, 4250);
          await page.clock.runFor(40);
          await page.locator('.district-tag[data-site=B][data-tone=overload]').waitFor();
          await capture('replay');
          await skip(page, copy.game.skip);
          await page.getByRole('heading', { name: /1 of 3 stars/ }).waitFor();
          await page.waitForFunction(() => {
            const tag = document.querySelector('.district-projection [data-site=B]');
            return tag && tag.getBoundingClientRect().right < 540;
          });
          await capture('result');
          await click(copy.game.campaign.WINTER);
          await tab('B');
          await buy(copy.game.B);
          await buy(copy.game.C);
          await tab('A');
          await click('50%');
          await capture('winter');
          await playPaused(page, copy.game.play);
          await skip(page, copy.game.skip);
          for (const season of ['SPRING', 'SUMMER'] as const) {
            await click(copy.game.campaign[season]);
            await page.getByText(copy.game.seasons[season], { exact: false }).first().waitFor();
            await playPaused(page, copy.game.play);
            await skip(page, copy.game.skip);
          }
          await click(copy.game.campaign.seeYear);
          await page.locator('[data-phase=final] .outcome-verdict h2').waitFor();
          await capture('summary');
        },
      );
    }, 120000);
  }
  test('settles quick undo and only dims a previous season', async () => {
    await withPage(browser, { viewport: { width: 1440, height: 900 } }, async (page) => {
      await initialize(page, 'en');
      const hold = async (key: string) => {
        let release!: () => void;
        const gate = new Promise<void>((resolve) => {
          release = resolve;
        });
        await page.route('**/plans/' + key, async (route) => {
          await gate;
          await route.continue();
        });
        return release;
      };
      const autumn = await hold('AUTUMN-half-sync-TA');
      const winter = await hold('WINTER-half-sync');
      await page.clock.install();
      await page.goto(webUrl);
      const click = (name: string) => page.getByRole('button', { name, exact: true }).click();
      await click(english.game.start);
      const busy = page.locator('.campaign-panel[aria-busy=true]');
      const opacity = async (expected: string) => {
        await busy.waitFor();
        const readings = page.locator('.game-peaks > div, .district-projection .district-tag');
        expect(await readings.count()).toBe(8);
        const values = await readings.evaluateAll((nodes) =>
          nodes.map((node) => getComputedStyle(node.closest('.game-peaks') ?? node).opacity),
        );
        expect(values).toEqual(Array(8).fill(expected));
      };
      const transformer = page
        .getByRole('tabpanel')
        .getByRole('button', { name: new RegExp(english.game.T) });
      await transformer.waitFor();
      const now = await page.evaluate(() => Date.now());
      await page.clock.pauseAt(new Date(now + 1000));
      const toggle = () => transformer.evaluate((node) => (node as HTMLButtonElement).click());
      await toggle();
      await opacity('1');
      autumn();
      await busy.waitFor({ state: 'hidden' });
      await page.clock.runFor(160);
      const clock = page.locator('.world-time');
      expect(await clock.innerText()).not.toBe('19:00');
      await toggle();
      await page.clock.runFor(800);
      const time = await page.getByRole('slider').getAttribute('aria-valuetext');
      expect(time).toBe('19:00');
      expect(await clock.innerText()).toBe(time);
      await page.clock.resume();
      await playPaused(page, english.game.play);
      await skip(page, english.game.skip);
      await click(english.game.campaign.WINTER);
      await opacity('0.6');
      winter();
      await busy.waitFor({ state: 'hidden' });
    });
  }, 30000);
  for (const width of [1440, 390, 320, 1024]) {
    test(`hardest day at ${width}px`, async () => {
      await withPage(
        browser,
        {
          viewport: { width, height: width <= 390 ? 844 : width === 1024 ? 768 : 900 },
          reducedMotion: 'reduce',
        },
        async (page) => {
          await initialize(page, 'pl');
          await page.goto(webUrl);
          const copy = polish.game;
          const click = (name: string) => page.getByRole('button', { name, exact: true }).click();
          await click(copy.start);
          const ready = async () => {
            await page.locator('.campaign-panel[aria-busy=false]').waitFor();
            await page.locator('.world-canvas[data-covered=false] canvas').waitFor();
          };
          const capture = async (name: string) => {
            await ready();
            await page.waitForFunction(() => {
              const bounds = (selector: string) =>
                document.querySelector(selector)?.getBoundingClientRect();
              const tag = (site: string) => bounds(`.district-projection [data-site="${site}"]`);
              const a = tag('A');
              const b = tag('B');
              const timeline = bounds('.world-timeline');
              const stage = document.querySelector('.world-canvas');
              // Tags keep their old places until the canvas takes the new stage height.
              return (
                a &&
                b &&
                timeline &&
                stage?.clientHeight === stage?.querySelector('canvas')?.clientHeight &&
                b.right > window.innerWidth * 0.5 &&
                a.bottom + 10 < timeline.top
              );
            });
            const news = await page.locator('.game-news').boundingBox();
            const top = await page
              .locator('.district-projection .district-tag')
              .evaluateAll((tags) =>
                Math.min(
                  ...tags.flatMap((tag) =>
                    [tag, ...tag.querySelectorAll('strong > .ui-icon, .live-export')].map(
                      (el) => el.getBoundingClientRect().top,
                    ),
                  ),
                ),
              );
            expect(top).toBeGreaterThanOrEqual(news!.y + news!.height);
            const boxes = await page
              .locator('.district-projection .district-tag')
              .evaluateAll((tags) =>
                tags.map((tag) => tag.getBoundingClientRect().toJSON() as DOMRect),
              );
            for (const [i, box] of boxes.entries()) {
              expect(box.left).toBeGreaterThanOrEqual(0);
              for (const other of boxes.slice(i + 1)) {
                expect(
                  box.right <= other.left ||
                    other.right <= box.left ||
                    box.bottom <= other.top ||
                    other.bottom <= box.top,
                ).toBe(true);
              }
            }
            const heading = page.locator('.forecast-heading');
            expect(
              await heading.evaluate(
                (row) =>
                  window.innerWidth === 320 ||
                  row.clientHeight === row.querySelector('h2')!.offsetHeight,
              ),
            ).toBe(true);
            expect(
              await page
                .locator('.game-panel')
                .evaluate(
                  (panel) =>
                    panel.scrollWidth <= panel.clientWidth &&
                    panel.getBoundingClientRect().right <= window.innerWidth &&
                    panel.getBoundingClientRect().left >= 0,
                ),
            ).toBe(true);
            await page.screenshot({ path: `../../build/forecast/${name}-${width}.png` });
          };
          const check = async (
            name: string,
            index: number,
            site: string,
            tone: string,
            peak: string,
            reading: string,
            hour: string,
            line: string,
          ) => {
            await capture(name);
            const tile = page.locator('.game-peaks > div').nth(index);
            const tag = page.locator(`.district-projection [data-site="${site}"]`);
            expect(await tile.getAttribute('data-tone')).toBe(tone);
            expect(await tile.locator('strong').innerText()).toBe(peak);
            expect(await tag.getAttribute('data-tone')).toBe(tone);
            expect(await tag.locator('.live-number').innerText()).toBe(reading);
            expect(await page.getByRole('slider').getAttribute('aria-valuetext')).toBe(hour);
            expect(await page.locator('.forecast-line').innerText()).toBe(line);
            expect(
              await page.locator('.forecast-line').evaluate((el) => el.clientHeight),
            ).toBeLessThan(width === 320 ? 60 : 45);
            expect(
              await page.locator('.game-panel').evaluate((el) => el.getBoundingClientRect().bottom),
            ).toBeLessThanOrEqual(page.viewportSize()!.height + 1);
          };
          const buy = async (item: string) => {
            await page
              .getByRole('tabpanel')
              .getByRole('button', { name: new RegExp(item) })
              .click();
            await ready();
          };
          const next = async (season: 'WINTER' | 'SPRING' | 'SUMMER') => {
            await click(copy.play);
            await click(copy.campaign[season]);
            await ready();
          };
          await check('01', 0, 'A', 'high', '103%', '102,9%', '19:00', copy.forecast.edge);
          await buy(copy.B);
          await check(
            '02',
            1,
            'B',
            'high',
            '<100%',
            '99,8%',
            '22:00',
            copy.forecast.late.replace('{{cheapStart}}', '22:00'),
          );
          await buy(copy.B);
          await next('WINTER');
          await page.locator('.outcome-hint').waitFor();
          await check(
            '03',
            3,
            'station',
            'overload',
            '136%',
            '135,6%',
            '18:45',
            copy.forecast.over,
          );
          await next('SPRING');
          await next('SUMMER');
          await capture('export');
          const value = page.locator('.game-peaks strong').first();
          expect(await value.textContent()).toContain('-112%');
          expect(await value.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true);
          await page.reload();
          await click(copy.start);
          await buy(copy.B);
          await buy(copy.I);
          await next('WINTER');
          await page.locator('#tab-B').click();
          await buy(copy.T);
          await next('SPRING');
          await page.locator('#tab-A').click();
          await buy(copy.C);
          await next('SUMMER');
          await capture('04');
          expect(await page.locator('.forecast-line').innerText()).toBe(copy.forecast.held);
        },
      );
    }, 60000);
  }

  for (const language of ['pl', 'en'] as const) {
    for (const width of [1440, 1024, 320]) {
      test(`plan fit ${language} at ${width}px`, async () => {
        const height = width === 1440 ? 900 : width === 1024 ? 768 : 844;
        await withPage(
          browser,
          { viewport: { width, height }, reducedMotion: 'reduce' },
          async (page) => {
            await initialize(page, language);
            await page.goto(webUrl);
            const copy = (language === 'en' ? english : polish).game;
            const click = (name: string) => page.getByRole('button', { name, exact: true }).click();
            await click(copy.start);
            const ready = () => page.locator('.campaign-panel[aria-busy=false]').waitFor();
            const measure = async () => {
              const dimensions = await page.locator('.game-body').evaluate((body) => ({
                content: body.scrollHeight,
                visible: body.clientHeight,
                page: document.documentElement.scrollWidth,
                panel: body.scrollWidth - body.clientWidth,
              }));
              expect(dimensions.page).toBe(width);
              expect(dimensions.panel).toBe(0);
              return dimensions;
            };

            const orders = {
              AUTUMN: ['BA', 'IA'],
              WINTER: ['BA', 'IA', 'CA'],
              SPRING: ['BA', 'IA', 'CA', 'TB'],
              SUMMER: ['BA', 'IA', 'CA', 'TB', 'IB'],
            };
            type Season = keyof typeof orders;
            const phone = async (season: Season) => {
              if (season === 'SUMMER') {
                await page.locator('.outcome-hint').waitFor();
                await page.waitForFunction(() => {
                  const tag = document.querySelector('.district-projection [data-site=A]');
                  const timeline = document.querySelector('.world-timeline');
                  return (
                    tag &&
                    timeline &&
                    tag.getBoundingClientRect().bottom + 10 < timeline.getBoundingClientRect().top
                  );
                });
                await page.screenshot({
                  path: `../../build/forecast/narrow-${language}-summer-320.png`,
                });
              }
              await measure();
            };
            const desktop = async (season: Season) => {
              const purchases = orders[season];
              const capture = (name: string) =>
                page.screenshot({ path: `../../build/forecast/${name}-${language}-${width}.png` });
              const toggle = async (key: string) => {
                await page.locator('#tab-' + key[1]).click();
                const name = copy[key[0] as 'B' | 'C' | 'I' | 'T'];
                await page
                  .getByRole('tabpanel')
                  .getByRole('button', { name: new RegExp(name) })
                  .click();
                await ready();
              };
              for (const key of purchases) {
                await toggle(key);
              }
              await page.locator('#tab-A').click();
              await page.locator('.game-shop em').first().waitFor();
              if (season === 'AUTUMN' || season === 'WINTER') {
                await capture(season === 'AUTUMN' ? 'fit' : 'fit-winter');
              }
              const { content, visible } = await measure();
              expect(content).toBeLessThanOrEqual(visible);
              for (const key of purchases.toReversed()) {
                await toggle(key);
              }
            };
            for (const season of ['AUTUMN', 'WINTER', 'SPRING', 'SUMMER'] as const) {
              if (season !== 'AUTUMN') {
                await click(copy.play);
                await click(copy.campaign[season]);
              }
              await ready();
              if (season === 'WINTER') {
                await page.locator('.outcome-hint').waitFor();
              }
              await (width === 320 ? phone : desktop)(season);
            }
          },
        );
      }, 60000);
    }
  }
});
