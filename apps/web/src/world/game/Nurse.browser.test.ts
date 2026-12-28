// SPDX-FileCopyrightText: 2026 Kilovista contributors
// SPDX-License-Identifier: Apache-2.0

// @vitest-environment node
import axe from 'axe-core';
import type { Browser, Page } from 'playwright-core';
import { afterAll, beforeAll, describe, expect, test } from 'vitest';
import { errorsOf, launchBrowser, playback, webUrl, withPage } from '../../integration/browser';
import { initialize } from '../../integration/consistency-support';

const folder = '../../build/world-nurse/';
async function shot(page: Page, name: string, fullPage = false) {
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await page.screenshot({ path: folder + name + '.png', fullPage });
}
async function audit(page: Page) {
  await page.addScriptTag({ content: axe.source });
  const issues = await page.evaluate(async () => {
    const result = await (window as Window & typeof globalThis & { axe: typeof axe }).axe.run();
    return result.violations.map((v) => [v.id, v.nodes.map((n) => n.target)]);
  });
  expect(issues).toEqual([]);
}

async function checkCalendar(page: Page) {
  const marks = await page.locator('.night-board canvas').evaluate((node) => {
    const canvas = node as HTMLCanvasElement;
    const { width, height } = canvas;
    const pixels = canvas.getContext('2d')!.getImageData(0, 0, width, height).data;
    // The centre of a filled dot is cyan. A missed ring has a clear centre
    // and a red or muted stroke eight pixels to its right on the 24 px drawing grid.
    const won = canvas.parentElement!.dataset.won === 'true';
    let ready = 0,
      missed = 0;
    for (let y = 12; y < height; y += 24) {
      for (let x = 12; x < width; x += 24) {
        const centre = 4 * (y * width + x);
        if (pixels[centre + 1]! > 150) {
          ready++;
        } else if (pixels[centre + 32]! > 180 && pixels[centre + 33]! > 150 === won) {
          missed++;
        }
      }
    }
    return { ready, missed };
  });
  const score = await page.locator('.outcome-value').first().innerText();
  expect(marks.missed).toBe(parseInt(score, 10));
  expect(marks.ready + marks.missed).toBe(365);
}

async function watch(page: Page) {
  const progress = page.locator('progress');
  await progress.waitFor();
  await page.waitForFunction(() => document.querySelector('progress')!.value >= 18);
  expect(await page.locator('.nurse-battery strong').innerText()).toBe('10 kWh');
  await shot(page, 'replay-year');
  await page.locator('.case-sun').waitFor();
  expect(await page.locator('.case-sun').innerText()).toContain('Night 19');
  await page.waitForFunction(() => document.querySelector('progress')!.value >= 64);
  expect(await page.locator('.nurse-battery').innerText()).toContain('In the car');
  await shot(page, 'replay-night');
  await page.locator('.nurse-ring').waitFor();
  await shot(page, 'replay-call');
  await page.locator('.outcome-verdict').waitFor();
}

async function tiles(page: Page) {
  const rows = page.locator('.case-rules');
  expect(await rows.count()).toBe(2);
  for (const row of await rows.all()) {
    const boxes = await row
      .locator('label')
      .evaluateAll((nodes) => nodes.map((n) => n.getBoundingClientRect()));
    expect(boxes).toHaveLength(5);
    for (const box of boxes) {
      expect(box.top).toBe(boxes[0]!.top);
      expect(Math.abs(box.width - boxes[0]!.width)).toBeLessThan(1);
    }
  }
}

async function verdicts(page: Page) {
  const enter = () => page.locator('.case-panel .game-entry').press('Enter');
  const radios = page.getByRole('radio');
  for (const [reserve, hour, name] of [
    [2, 0, 'overload'],
    [3, 2, 'savings'],
    [2, 2, 'won'],
  ] as const) {
    await radios.nth(reserve).press('Space');
    await radios.nth(5 + hour).press('Space');
    await enter();
    await page.locator('.case-progress').waitFor();
    await enter();
    await page.locator('.outcome-verdict').waitFor();
    await audit(page);
    await checkCalendar(page);
    await shot(page, name);
    await enter();
  }
  await page.locator('.case-panel[data-case=C][data-phase=plan]').waitFor();
  await page.goBack();
  await page.locator('.case-entry[data-place=nurse]').waitFor();
}

describe.runIf(webUrl)('Nurse on call', () => {
  let browser: Browser;
  beforeAll(async () => {
    browser = await launchBrowser();
  });
  afterAll(async () => {
    await browser?.close();
  });
  test.runIf(playback)(
    'replays a winning miss and replaces the map case with the campaign',
    async () => {
      await withPage(
        browser,
        { viewport: { width: 1440, height: 900 }, reducedMotion: 'no-preference' },
        async (page) => {
          const errors = errorsOf(page);
          const before = new URL('/favicon.svg', webUrl).href;
          await page.addInitScript(() => {
            for (const id of [
              'eight-cars',
              'before-the-frost',
              'east-west-roof',
              'dearest-quarter-hour',
            ]) {
              localStorage.setItem('kilovista.cases.' + id, '3');
            }
          });
          await page.goto(before);
          await initialize(page, 'en');
          await page.goto(webUrl!);
          await page.locator('.district-projection[data-settled=true]').waitFor();
          await page.locator('.case-pin[data-place=nurse]:enabled').press('Enter');
          await page.getByRole('radio').nth(2).press('Space');
          const action = page.locator('.case-panel .game-entry');
          await action.press('Enter');
          await page.locator('.night-board').waitFor();
          expect(await page.locator('.nurse-battery strong').innerText()).toBe('16 kWh');
          await page.getByText('The car has not fully recharged since its last trip.').waitFor();
          await page.locator('.nurse-ring').waitFor();
          expect(await page.locator('.case-sun').innerText()).toContain('Night 237');
          expect(await page.locator('.nurse-outline').count()).toBe(0);
          await shot(page, 'replay-winning-miss');
          await page.locator('.outcome-verdict').waitFor();
          expect(await page.locator('.case-sun,.nurse-battery,.nurse-outline').count()).toBe(0);
          await action.press('Enter');
          await page.locator('.game-panel[data-phase=plan]').waitFor();
          await page.goBack();
          await page.locator('.case-entry[data-place=nurse]').waitFor();
          await page.goBack();
          expect(page.url()).toBe(before);
          expect(errors).toEqual([]);
        },
      );
    },
    60000,
  );
  test('continues from the bakery to the nurse when the earlier cases are complete', async () => {
    await withPage(browser, { reducedMotion: 'reduce' }, async (page) => {
      const errors = errorsOf(page);
      await initialize(page, 'en');
      await page.addInitScript(() => {
        for (const site of ['house', 'eight-cars', 'before-the-frost', 'east-west-roof']) {
          localStorage.setItem('kilovista.cases.' + site, '3');
        }
      });
      await page.goto(webUrl!);
      await page.locator('.case-entry[data-place=bakery]:enabled').press('Enter');
      const slider = page.getByRole('slider');
      for (let i = 0; i < 3; i++) {
        await slider.press('ArrowLeft');
      }
      await page.getByRole('radio').nth(2).press('Space');
      const action = page.locator('.case-panel .game-entry');
      await action.press('Enter');
      await page.locator('.case-progress').waitFor();
      await action.press('Enter');
      await page.locator('.outcome-verdict').waitFor();
      expect(await action.innerText()).toContain('Nurse on call');
      await action.press('Enter');
      await page.locator('.nurse-view').waitFor();
      await page.locator('.header-exit').press('Enter');
      await page.locator('.case-pin[data-place=nurse][data-next=true]').waitFor();
      expect(errors).toEqual([]);
    });
  }, 30000);
  for (const [width, height] of [
    [1440, 900],
    [1280, 720],
    [1024, 768],
    [390, 844],
  ] as const) {
    test.runIf(width === 1440 ? playback : webUrl)(
      'plays from Start at ' + width,
      async () => {
        const motion = width === 1440;
        const language = width <= 1024 ? 'pl' : 'en';
        await withPage(
          browser,
          { viewport: { width, height }, reducedMotion: motion ? 'no-preference' : 'reduce' },
          async (page) => {
            const errors = errorsOf(page);
            await initialize(page, language);
            await page.goto(webUrl!);
            const pin = page.locator('.case-pin[data-place=nurse]:enabled');
            await pin.waitFor();
            await page.locator('.district-projection[data-settled=true]').waitFor();
            await shot(page, 'start-' + width);
            if (width === 390) {
              await shot(page, 'start-390-full', true);
            }
            await pin.press('Enter');
            const ready = page.locator('.nurse-view .world-canvas[data-covered=false] canvas');
            await ready.waitFor();
            expect(page.url()).toContain('?case=nurse-on-call');
            await page.goBack();
            await page.locator('.case-entry[data-place=nurse]').press('Enter');
            await ready.waitFor();
            const radios = page.getByRole('radio');
            await radios.nth(4).press('Space');
            expect(await page.locator('.nurse-battery strong').innerText()).toBe('22 kWh');
            if (motion) {
              await shot(page, 'plan-22');
            }
            await page.reload();
            await ready.waitFor();
            await tiles(page);
            expect(await radios.nth(0).isChecked()).toBe(true);
            expect(await radios.nth(7).isChecked()).toBe(true);
            await audit(page);
            await shot(page, 'plan-' + width);
            const action = page.locator('.case-panel .game-entry');
            await action.press('Enter');
            if (motion) {
              await watch(page);
            }
            await page.locator('.outcome-verdict').waitFor();
            expect(await page.locator('.nurse-battery strong').innerText()).toBe('10 / 15 kWh');
            await audit(page);
            await checkCalendar(page);
            await shot(page, 'lost-' + width);
            await action.press('Enter');
            expect(await radios.nth(0).isChecked()).toBe(true);
            expect(await radios.nth(7).isChecked()).toBe(true);
            if (motion) {
              await verdicts(page);
            }
            expect(errors).toEqual([]);
          },
        );
      },
      90000,
    );
  }
});
