// SPDX-FileCopyrightText: 2026 Kilovista contributors
// SPDX-License-Identifier: Apache-2.0
// @vitest-environment node

import type { WorldDay } from '../api/client';
import type { Browser } from 'playwright-core';
import { afterAll, beforeAll, describe, expect, test } from 'vitest';
import { errorsOf, pageWidth, launchBrowser, webUrl, withPage } from '../integration/browser';
import {
  assertShell,
  assertSkipFocus,
  initialize,
  matrix,
} from '../integration/consistency-support';
import { textContrast } from '../integration/shell-contrast';
import english from '../i18n/locales/en/world.json';
import polish from '../i18n/locales/pl/world.json';

describe.skipIf(!webUrl)('Living estate shell', () => {
  let browser: Browser;
  beforeAll(async () => {
    browser = await launchBrowser();
  });
  afterAll(async () => {
    await browser?.close();
  });

  test.each(['en', 'pl'] as const)(
    'holds free play controls still during day requests in %s',
    async (language) => {
      for (const viewport of [
        { width: 1440, height: 900 },
        { width: 1024, height: 768 },
        { width: 390, height: 844 },
        { width: 320, height: 640 },
      ]) {
        await withPage(browser, { viewport, reducedMotion: 'reduce' }, async (page) => {
          await initialize(page, language);
          const slider = page.locator('#world-night-share');
          const positions = () =>
            page
              .locator('.world-controls .tutorial-link, #world-night-share')
              .evaluateAll((nodes) => nodes.map((node) => node.getBoundingClientRect().top));
          const samples: number[][] = [];
          for (const night of [55, 60]) {
            const url = '**/world/days/' + night + '-synchronised-0';
            let release!: () => void;
            const held = new Promise<void>((resolve) => {
              release = resolve;
            });
            await page.route(url, async (route) => {
              await held;
              await route.continue();
            });
            const request = page.waitForRequest(url);
            if (night === 55) {
              await page.goto(new URL('/?world=district&night=55', webUrl).href);
            } else {
              await slider.fill(String(night));
            }
            await request;
            const notice = page.locator('.world-heading output:not(:empty)');
            await notice.waitFor();
            await page.evaluate(() => document.fonts.ready.then(() => true));
            await page.waitForFunction(() => {
              const output = document.querySelector('.world-heading output:not(:empty)');
              return output && getComputedStyle(output).opacity === '1';
            });
            const heading = page.locator('.world-heading');
            const box = (await heading.boundingBox())!;
            const title = (await heading.locator('h1').boundingBox())!;
            const status = (await notice.boundingBox())!;
            expect(status.x).toBeGreaterThanOrEqual(box.x);
            expect(status.x + status.width).toBeLessThanOrEqual(box.x + box.width);
            // Firefox rounds the top and height separately at a shared edge.
            expect(status.y).toBeGreaterThanOrEqual(title.y + title.height - 0.01);
            expect(status.y + status.height).toBeLessThanOrEqual(box.y + box.height + 0.01);
            const question = heading.locator('.world-question span');
            expect(await question.boundingBox()).toEqual(status);
            expect(await question.evaluate((node) => getComputedStyle(node).opacity)).toBe('0');
            samples.push(await positions());
            release();
            await page.locator('.world-heading output:empty').waitFor({ state: 'attached' });
            expect(await page.locator('.world-unavailable').count()).toBe(0);
            expect(await question.evaluate((node) => getComputedStyle(node).opacity)).toBe('1');
            expect(await question.boundingBox()).toEqual(status);
            samples.push(await positions());
          }
          expect(samples[0]).toHaveLength(2);
          for (const position of samples.slice(1)) {
            expect(position).toEqual(samples[0]);
          }
        });
      }
    },
    60000,
  );

  test('shows Block C at its final position from the first reduced-motion frame', async () => {
    await withPage(
      browser,
      { viewport: { width: 1440, height: 900 }, reducedMotion: 'reduce' },
      async (page) => {
        await initialize(page, 'en');
        await page.goto(new URL('/', webUrl).href);
        const entry = page.locator('.case-menu .explore');
        await page.locator('.case-map .district-projection[data-settled=true]').waitFor();
        const samples = await entry.evaluateHandle((button) => {
          const points: number[][] = [];
          function sample() {
            const tag = document.querySelector('.district-projection [data-site=C]');
            if (tag?.checkVisibility({ visibilityProperty: true })) {
              const { x, y } = tag.getBoundingClientRect();
              points.push([x, y]);
            }
            frame = requestAnimationFrame(sample);
          }
          let frame = 0;
          button.addEventListener('click', sample, { once: true, capture: true });
          return () => {
            cancelAnimationFrame(frame);
            return points;
          };
        });
        await entry.click();
        const tag = page.locator('.district-projection[data-settled=true] [data-site=C]');
        await tag.waitFor();
        const points = await samples.evaluate(
          (stop) =>
            new Promise<number[][]>((resolve) => {
              requestAnimationFrame(() => resolve(stop()));
            }),
        );
        const final = await tag.boundingBox();
        expect(points.length).toBeGreaterThan(0);
        for (const point of points) {
          expect(Math.abs(point[0]! - final!.x)).toBeLessThanOrEqual(1);
          expect(Math.abs(point[1]! - final!.y)).toBeLessThanOrEqual(1);
        }
      },
    );
  }, 60000);

  test.each(['en', 'pl'] as const)(
    'fits Start and free play controls in %s',
    async (language) => {
      await withPage(browser, { reducedMotion: 'reduce' }, async (page) => {
        await initialize(page, language);
        const copy = language === 'pl' ? polish : english;
        const sizes = [
          [1440, 900],
          [1024, 768],
          [390, 844],
          [320, 640],
          [900, 768],
          [1550, 900],
          [1366, 768],
          [1280, 720],
        ] as const;
        const checkButtons = async (selector: string) => {
          expect(await pageWidth(page)).toBe(page.viewportSize()!.width);
          const buttons = await page.locator(selector).evaluateAll((nodes) =>
            nodes.map((node) => {
              const { x, y, width, height } = node.getBoundingClientRect();
              return {
                x,
                y,
                width,
                height,
                clipped:
                  node.scrollWidth > node.clientWidth || node.scrollHeight > node.clientHeight,
              };
            }),
          );
          for (const button of buttons) {
            expect(button.clipped).toBe(false);
            expect(Math.min(button.width, button.height)).toBeGreaterThanOrEqual(44);
            expect(button.x).toBeGreaterThanOrEqual(0);
            expect(button.x + button.width).toBeLessThanOrEqual(page.viewportSize()!.width);
          }
          return buttons;
        };
        await page.goto(new URL('/', webUrl).href);
        const entry = page.getByRole('button', {
          name: copy.cases.freePlay.title + ' ' + copy.cases.freePlay.hint,
        });
        await entry.waitFor();
        for (const [width, height] of sizes) {
          await page.setViewportSize({ width, height });
          const [years, help] = await checkButtons('.start-links button');
          expect(years!.height).toBeGreaterThanOrEqual(48);
          for (const side of ['width', 'height', 'y'] as const) {
            expect(Math.abs(help![side] - years![side])).toBeLessThan(0.1);
          }
          await checkButtons('.case-entry, .explore');
          expect(
            await page.locator('.case-menu').evaluate(
              (menu) =>
                menu.scrollWidth <= menu.clientWidth &&
                (innerWidth < 1200 ||
                  (menu.scrollHeight <= menu.clientHeight &&
                    // Firefox adds float32 top and height in double precision.
                    Math.fround(menu.getBoundingClientRect().bottom) <= innerHeight)),
            ),
          ).toBe(true);
          expect(
            width === 320 ||
              (await entry
                .locator('small')
                .evaluate(
                  (line) =>
                    line.clientHeight <= Math.ceil(parseFloat(getComputedStyle(line).lineHeight)),
                )),
          ).toBe(true);
        }
        await entry.click();
        await page.locator('.world-batteries').waitFor();
        for (const [width, height] of sizes) {
          await page.setViewportSize({ width, height });
          await checkButtons('.tutorial-link');
          const cells = await checkButtons('.world-batteries button');
          expect(cells).toHaveLength(5);
          const rows = new Set(cells.map((cell) => cell.y));
          expect([...rows].map((y) => cells.filter((cell) => cell.y === y).length)).toEqual(
            width >= 900 && width < 1550 ? [3, 2] : [5],
          );
          const grid = await page.locator('.world-batteries').boundingBox();
          for (const y of rows) {
            const row = cells.filter((cell) => cell.y === y);
            const center = (row[0]!.x + row.at(-1)!.x + row.at(-1)!.width) / 2;
            expect(center).toBeCloseTo(grid!.x + grid!.width / 2, 0);
          }
        }
      });
    },
    60000,
  );

  test('returns from Estate B to the original still Start and traverses the world', async () => {
    await withPage(browser, { reducedMotion: 'no-preference' }, async (page) => {
      await initialize(page, 'en');
      const home = new URL('/', webUrl).href;
      await page.goto(home);
      await page.getByText(english.cases.freePlay.title).click();
      const estate = page.locator('[data-site=B]');
      await estate.waitFor();
      const canvas = page.locator('.world-canvas[data-covered=false] canvas');
      const first = await canvas.elementHandle();
      await page.evaluate(() => document.fonts.ready.then(() => true));
      const shot = (n: number) =>
        page.screenshot({ path: `../../build/world-preview/start-${n}.png` });
      // Free play resizes the existing canvas. Wait for the district camera to
      // finish the projection at that size, then let its frame reach the screen.
      await page.locator('.district-projection[data-settled=true] [data-site=B][style]').waitFor();
      await page.evaluate(() => new Promise((resolve) => requestAnimationFrame(resolve)));
      const still = await shot(1);
      await page.waitForTimeout(2000);
      expect((await shot(2)).equals(still)).toBe(true);
      await estate.click();
      await page.locator('#world-house').waitFor();
      expect(page.url()).toBe(home + '?world=estate&estate=B');
      await page.goBack();
      await estate.waitFor();
      expect(page.url()).toBe(home);
      expect(await canvas.evaluate((node, original) => node === original, first)).toBe(true);
      await page.goForward();
      await page.locator('#world-house').selectOption('12');
      await page.locator('.world-house-tag').waitFor();
      await page.goBack();
      await page.locator('.world-transformer-tag').waitFor();
      await page.goBack();
      await page.locator('[data-site=C]').click();
      await page.locator('.block-band').first().waitFor();
      await page.keyboard.press('Escape');
      await page.locator('.tutorial-link').click();
      expect(page.url()).toBe(home);
      const start = page.getByRole('button', { name: english.game.start, exact: true });
      await start.click();
      await page.locator('[data-phase=plan]:not(.tutorial-panel)').waitFor();
      expect(await page.locator('.world-play').count()).toBe(0);
      await page.getByRole('button', { name: english.game.play }).click();
      await page.locator('.game-days').waitFor();
      await page.locator('[data-phase=result]').waitFor({ timeout: 45000 });
      await page.goBack();
      await start.waitFor();
      await page.goForward();
      await page.locator('[data-phase=result]').waitFor();
      await page.getByRole('button', { name: english.game.end }).click();
      await start.waitFor();
      await page.goBack();
      await page.getByRole('heading', { name: english.cases.freePlay.title }).waitFor();
      expect(page.url()).toBe(home + '?world=district');
      await page.goBack();
      await page.locator('.block-band').first().waitFor();
      expect(page.url()).toBe(home + '?world=district&level=block');
    });
  }, 120000);

  test.each(['en', 'pl'] as const)(
    'reads one free-play pair through house zoom in %s',
    async (language) => {
      await withPage(
        browser,
        { viewport: { width: 1280, height: 900 }, reducedMotion: 'reduce' },
        async (page) => {
          await initialize(page, language);
          const world = language === 'en' ? english : polish;
          const estate = language === 'en' ? english.labelsEstate : polish.labelsEstate;
          const requests: string[] = [];
          page.on('request', (request) => {
            const path = new URL(request.url()).pathname;
            if (path.includes('/world/days/') || request.method() === 'POST') {
              requests.push(request.method() + ' ' + path);
            }
          });
          const response = page.waitForResponse('**/world/days/55-coordinated-25');
          await page.goto(
            new URL('/?world=district&night=55&timers=coordinated&battery=25', webUrl).href,
          );
          const day = (await (await response).json()) as WorldDay;
          await page.locator('.world-heading output:empty').waitFor({ state: 'attached' });
          expect(await page.locator('.world-unavailable').count()).toBe(0);
          const car = day.estateA.cars.find((c) => c.chargingW.some((w) => w > 1000))!;
          const step = car.chargingW.findIndex((w) => w > 1000);
          await page.getByRole('slider', { name: world.timeline }).fill(String(step));
          const ratio = String(day.estateA.transformerRatio[step]);
          expect(await page.locator('.district-grid meter').nth(1).getAttribute('value')).toBe(
            ratio,
          );
          await page.locator('[data-site="A"]').click();
          expect(await page.locator('.detail-stage .world-grid meter').getAttribute('value')).toBe(
            ratio,
          );
          await page.locator('#world-house').selectOption(String(car.houseId));
          const power = new Intl.NumberFormat(language, {
            minimumFractionDigits: 1,
            maximumFractionDigits: 1,
          }).format(car.chargingW[step]! / 1000);
          const price = new Intl.NumberFormat(language, {
            style: 'currency',
            currency: 'PLN',
            currencyDisplay: 'narrowSymbol',
          }).format(day.estateA.houses[car.houseId]!.cost);
          for (const [label, value] of [
            [estate.charging, power + ' kW'],
            [world.costToday, price],
          ] as const) {
            const metric = page.locator('.world-house-metric').filter({ hasText: label });
            await metric.waitFor();
            expect(await metric.locator('dd').textContent()).toBe(value);
          }
          expect(requests.toSorted()).toEqual([
            'GET /api/v1/world/days/55-coordinated-25',
            'GET /api/v1/world/days/55-synchronised-25',
          ]);
        },
      );
    },
  );

  test('shows Riverside and its timeline at 1024 × 768 and on mobile', async () => {
    const viewport = { width: 1024, height: 768 };
    await withPage(browser, { viewport, reducedMotion: 'reduce' }, async (page) => {
      await initialize(page, 'en');
      const errors = errorsOf(page);
      await page.goto(new URL('/?world=district&night=100', webUrl).href);
      await page.getByRole('slider', { name: english.timeline }).fill('40');
      const selector = '.world-canvas[data-covered="false"] canvas';
      const canvas = page.locator(selector);
      await canvas.waitFor();
      expect(await page.locator('.start-stage .game-peaks strong').count()).toBe(4);
      expect(
        await page.locator('.district-projection button .game-homes').allTextContents(),
      ).toEqual(['80 homes', '60 homes']);
      const original = await canvas.elementHandle();
      const sameCanvas = async () => {
        expect(await canvas.evaluate((node, first) => node === first, original)).toBe(true);
      };
      const capture = async (name: string) => {
        await page.evaluate(
          () =>
            new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))),
        );
        await page.screenshot({ path: `../../build/world-preview/${name}.png` });
      };
      for (const size of [viewport, { width: 390, height: 844 }]) {
        await page.setViewportSize(size);
        await capture('district-' + size.width);
        const tags = ['A', 'B', 'C', 'station'].map((id) => `[data-site="${id}"]`);
        for (const target of [selector, '.world-timeline', ...tags]) {
          const box = await page.locator(target).boundingBox();
          expect(box!.width).toBeGreaterThan(0);
          expect(box!.y).toBeGreaterThanOrEqual(0);
          expect(box!.x).toBeGreaterThanOrEqual(0);
          expect(box!.x + box!.width).toBeLessThanOrEqual(size.width);
          expect(box!.y + box!.height).toBeLessThanOrEqual(size.height);
        }
        await page.locator('[data-site="B"]').click();
        await page.getByRole('figure', { name: english.sceneB }).waitFor();
        await sameCanvas();
        const tag = page.locator('.world-transformer-tag');
        const panel =
          size.width === 390 ? 0 : (await page.locator('.world-controls').boundingBox())!.width;
        expect((await tag.boundingBox())!.x).toBeGreaterThanOrEqual(panel);
        await page.locator('#world-house').selectOption('12');
        await page.locator('.world-house-tag').waitFor();
        await sameCanvas();
        await page.keyboard.press('Escape');
        await tag.waitFor();
        await page.keyboard.press('Escape');
        await page.locator('[data-site="B"]').waitFor();
        await sameCanvas();
      }
      await page.setViewportSize({ width: 1440, height: 900 });
      for (const mode of ['SYNCHRONISED', 'STAGGERED', 'COORDINATED'] as const) {
        await page
          .getByRole('button', {
            name: english[mode]
              .replace('{{cheapStart}}', '22:00')
              .replace('{{spreadHours}}', '22–02'),
          })
          .click();
        expect(await page.locator('.world-time').innerText()).toBe('22:00');
        await capture('district-' + mode.toLowerCase());
      }
      await page.locator('[data-site="C"]').click();
      await page.locator('.block-band').first().click();
      await page.locator('.block-hint').waitFor();
      await page.keyboard.press('Escape');
      await page.locator('[data-site="B"]').click();
      await page.locator('#world-house').waitFor();
      await capture('estate-b');
      await page.keyboard.press('Escape');
      await page.locator('[data-site="A"]').waitFor();
      await canvas.dispatchEvent('webglcontextlost');
      await page.locator('.district-map svg').waitFor();
      await page.locator('[data-site="A"]').click();
      await page.locator('.world-map').waitFor();
      expect(errors).toEqual([]);
    });
  }, 90000);

  test('fits Polish overload tags between the panels and opens the procedural estate', async () => {
    await withPage(browser, { reducedMotion: 'reduce' }, async (page) => {
      await initialize(page, 'pl');
      await page.goto(new URL('/?world=district&night=100', webUrl).href);
      await page.locator('.district-projection').waitFor();
      await page.getByRole('slider', { name: polish.timeline }).fill('40');
      const alarm = page.locator('[data-site=station][data-tone=overload] svg');
      await alarm.waitFor();
      for (const width of [900, 1024, 1350, 1586, 2000]) {
        await page.setViewportSize({ width, height: 900 });
        await expect
          .poll(() =>
            page.evaluate(() => {
              const left = document.querySelector('.world-controls')!.getBoundingClientRect().right;
              const right = document.querySelector('.district-grid')!.getBoundingClientRect().left;
              return [...document.querySelectorAll('.district-projection button')].every(
                (button) => {
                  const box = button.getBoundingClientRect();
                  return box.left >= left && box.right <= right;
                },
              );
            }),
          )
          .toBe(true);
      }
      await page.locator('[data-site=A]').click();
      await page.locator('.world-canvas[data-covered="false"] canvas').waitFor();
      expect(await page.locator('#world-house option').count()).toBe(81);
    });
  }, 30000);

  test('captures block C before and at the synchronised peak', async () => {
    const viewport = { width: 1440, height: 900 };
    await withPage(browser, { viewport, reducedMotion: 'reduce' }, async (page) => {
      await initialize(page, 'en');
      const errors = errorsOf(page);
      await page.goto(new URL('/?world=district&level=block&night=100', webUrl).href);
      await page.locator('.world-canvas[data-covered="false"] canvas').waitFor();
      for (const size of [viewport, { width: 1024, height: 768 }, { width: 390, height: 844 }]) {
        await page.setViewportSize(size);
        for (const step of [28, 40]) {
          await page.getByRole('slider', { name: english.timeline }).fill(String(step));
          await page.evaluate(
            () =>
              new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))),
          );
          const hour = step === 28 ? '19' : '22';
          expect(await page.locator('.world-time').innerText()).toBe(hour + ':00');
          await page.screenshot({
            path: `../../build/world-preview/block-100-synchronised-${hour}00-${size.width}.png`,
            fullPage: true,
          });
        }
      }
      expect(errors).toEqual([]);
    });
  }, 30000);

  test.each(matrix)('$language $size.name', async ({ language, size }) => {
    const copy = language === 'pl' ? polish : english;
    await withPage(browser, { ...size, reducedMotion: 'reduce' }, async (page) => {
      await initialize(page, language);
      const errors = errorsOf(page);
      await page.goto(new URL('/?world=estate', webUrl).href);
      await page
        .getByRole('heading', { name: copy.estateName.replace('{{estate}}', 'A') })
        .waitFor();
      const narrow = size.name === 'narrow';
      await assertShell(
        page,
        narrow ? ['.world-viewport', '.world-timeline'] : ['h1', '.world-lever input'],
      );
      const disclosure = page.locator('.world-layers');
      expect(await disclosure.getAttribute('open')).toBe(narrow ? null : '');
      if (narrow) {
        await page.getByText(copy.layersAndLimits, { exact: true }).click();
      }
      await expect
        .poll(() => page.getByRole('checkbox', { name: copy.energyFlow, exact: true }).count())
        .toBe(1);
      expect(await page.getByRole('checkbox', { name: copy.gridLimits, exact: true }).count()).toBe(
        1,
      );
      const play = page.getByRole('button', {
        name: (language === 'pl' ? polish.labelsDistrict : english.labelsDistrict).play,
      });
      expect(await textContrast(play)).toBeGreaterThanOrEqual(4.5);
      await assertSkipFocus(page);
      expect(errors).toEqual([]);
    });
  });

  test('keeps at least 45% of a 1024 × 768 viewport open to the scene', async () => {
    const viewport = { width: 1024, height: 768 };
    await withPage(browser, { viewport, reducedMotion: 'reduce' }, async (page) => {
      await initialize(page, 'en');
      await page.goto(new URL('/?world=estate', webUrl).href);
      const canvas = page.locator('.world-canvas[data-covered="false"] canvas');
      await canvas.waitFor();
      const [scene, left, right, timeline] = await Promise.all([
        canvas.boundingBox(),
        page.locator('.world-controls').boundingBox(),
        page.locator('.world-grid').boundingBox(),
        page.getByRole('region', { name: english.timeline }).boundingBox(),
      ]);
      for (const box of [scene!, timeline!]) {
        expect(box.x).toBeGreaterThanOrEqual(0);
        expect(box.y).toBeGreaterThanOrEqual(0);
        expect(box.x + box.width).toBeLessThanOrEqual(viewport.width);
        expect(box.y + box.height).toBeLessThanOrEqual(viewport.height);
      }

      const covered = [left!, right!].reduce((area, panel) => {
        const width = Math.min(scene!.x + scene!.width, panel.x + panel.width);
        const height = Math.min(scene!.y + scene!.height, panel.y + panel.height);
        return (
          area +
          Math.max(0, width - Math.max(scene!.x, panel.x)) *
            Math.max(0, height - Math.max(scene!.y, panel.y))
        );
      }, 0);
      const visibleRatio =
        (scene!.width * scene!.height - covered) / (viewport.width * viewport.height);
      expect(visibleRatio).toBeGreaterThanOrEqual(0.45);
      expect(await page.locator('.world-layers').getAttribute('open')).toBeNull();
    });
  });

  test('picks a procedural house and cuts to it with reduced motion', async () => {
    await withPage(
      browser,
      { viewport: { width: 1440, height: 900 }, reducedMotion: 'reduce' },
      async (page) => {
        await initialize(page, 'en');
        const errors = errorsOf(page);
        await page.goto(new URL('/?world=estate', webUrl).href);
        const canvas = page.locator('.world-canvas[data-covered="false"] canvas');
        await canvas.waitFor();
        await page.getByRole('slider', { name: english.timeline }).fill('40');
        await page.getByRole('slider', { name: english.share }).fill('100');
        await canvas.click({ position: { x: 601, y: 464 } });
        const house = page.getByRole('region', { name: 'House 65' });
        await house.waitFor();
        const tag = page.locator('.world-house-tag');
        const settled = await tag.evaluate(async (element) => {
          const first = element.style.cssText;
          await new Promise((resolve) =>
            requestAnimationFrame(() => requestAnimationFrame(resolve)),
          );
          return element.style.cssText === first;
        });
        expect(settled).toBe(true);
        const [view, label] = await Promise.all([canvas.boundingBox(), tag.boundingBox()]);
        expect(Math.abs(label!.x + label!.width / 2 - (view!.x + view!.width / 2))).toBeLessThan(
          50,
        );
        expect(await house.innerText()).toContain('7.2 kW');
        await house.getByRole('button', { name: 'Back to estate' }).click();
        await page.getByRole('region', { name: english.localGrid }).waitFor();
        expect(errors).toEqual([]);
      },
    );
  }, 30_000);
});
