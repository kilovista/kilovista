// SPDX-FileCopyrightText: 2026 Kilovista contributors
// SPDX-License-Identifier: Apache-2.0

// @vitest-environment node
import axe from 'axe-core';
import type { Browser, Page } from 'playwright-core';
import { afterAll, beforeAll, describe, expect, test } from 'vitest';
import { errorsOf, launchBrowser, playback, webUrl, withPage } from '../../integration/browser';
import { initialize } from '../../integration/consistency-support';

async function accessible(page: Page) {
  await page.addScriptTag({ content: axe.source });
  const issues = await page.evaluate(async () => {
    const result = await (window as Window & typeof globalThis & { axe: typeof axe }).axe.run();
    return result.violations.map((v) => [v.id, v.nodes.map((n) => n.target)]);
  });
  expect(issues).toEqual([]);
}

async function capture(page: Page, name: string) {
  expect(await page.locator('main').innerText()).not.toContain('NaN');
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await page.screenshot({ path: '../../build/world-bakery/' + name + '.png', fullPage: false });
}

async function captureStart(page: Page, width: number) {
  if (width === 1440 || width === 390) {
    await capture(page, 'start-' + width);
  }
  if (width === 390) {
    await page.screenshot({ path: '../../build/world-bakery/start-390-full.png', fullPage: true });
  }
}

async function checkControls(page: Page) {
  const slider = page.getByRole('slider');
  const radios = page.getByRole('radio');
  const meter = page.locator('.bakery-meter strong');
  await slider.press('ArrowRight');
  await slider.press('ArrowRight');
  expect(await slider.getAttribute('aria-valuetext')).toBe('00:00');
  const rail = (await page.locator('.kv-rail').boundingBox())!;
  for (const [i, time] of [
    [8, '23:00'],
    [10, '01:00'],
  ] as const) {
    await page.mouse.click(rail.x + (rail.width * i) / 11, rail.y + rail.height / 2);
    expect(await slider.getAttribute('aria-valuetext')).toBe(time);
  }
  await page.reload();
  await page.locator('.bakery-view .world-canvas[data-covered=false] canvas').waitFor();
  expect(await slider.getAttribute('aria-valuetext')).toBe('22:00');
  expect(await radios.nth(3).isChecked()).toBe(true);
  expect(await meter.innerText()).toBe('35 / 50 kW');
  const tiles = await page
    .locator('.case-rules label')
    .evaluateAll((nodes) => nodes.map((n) => n.getBoundingClientRect()));
  expect(tiles).toHaveLength(5);
  for (const tile of tiles) {
    expect(tile.top).toBe(tiles[0]!.top);
    expect(Math.abs(tile.width - tiles[0]!.width)).toBeLessThan(1);
  }
}

async function playNight(page: Page) {
  const start = new Date('2026-11-01T10:00:00Z');
  await page.clock.install({ time: start });
  await page.clock.pauseAt(new Date(start.getTime() + 1008));
  await page.locator('.case-panel .game-entry').press('Enter');
  await page.locator('.case-progress').waitFor();
  let elapsed = 0;
  for (const [ms, time] of [
    [7712, '21:15'],
    [12304, '02:45'],
    [12720, '03:15'],
  ] as const) {
    await page.clock.runFor(ms - elapsed);
    elapsed = ms;
    expect(await page.locator('.case-panel time').innerText()).toBe(time);
    expect(await page.locator('.bakery-meter time').innerText()).toBe(time);
    await capture(page, 'replay-' + time.replace(':', ''));
  }
  await page.clock.runFor(20200 - elapsed);
  await page.clock.resume();
}

describe.runIf(playback)('Bakery', () => {
  let browser: Browser;
  beforeAll(async () => {
    browser = await launchBrowser();
  });
  afterAll(async () => {
    await browser?.close();
  });
  for (const [width, height, language] of [
    [1440, 900, 'en'],
    [1280, 720, 'en'],
    [1024, 768, 'pl'],
    [390, 844, 'pl'],
  ] as const) {
    test(
      'plays the bakery from Start at ' + width,
      async () => {
        await withPage(
          browser,
          {
            viewport: { width, height },
            reducedMotion: width === 1440 ? 'no-preference' : 'reduce',
          },
          async (page) => {
            const errors = errorsOf(page);
            await initialize(page, language);
            const root = new URL('/', webUrl).href;
            await page.goto(root);
            const pin = page.locator('.case-pin[data-place=bakery]:enabled');
            await pin.waitFor();
            await page.locator('.district-projection[data-settled=true]').waitFor();
            await captureStart(page, width);
            await pin.press('Enter');
            const ready = page.locator('.bakery-view .world-canvas[data-covered=false] canvas');
            await ready.waitFor();
            expect(page.url()).toBe(root + '?case=dearest-quarter-hour');
            const slider = page.getByRole('slider');
            const radios = page.getByRole('radio');
            const action = page.locator('.case-panel .game-entry');
            const enter = () => action.press('Enter');
            const meter = page.locator('.bakery-meter strong');
            await checkControls(page);
            await capture(page, 'plan-' + width + '-' + language);
            await accessible(page);
            if (width === 1440) {
              await playNight(page);
            } else {
              await enter();
              await page.locator('.case-progress').waitFor();
              await enter();
            }
            await page.locator('.outcome-verdict').waitFor();
            expect(await page.locator('.bakery-meter time').innerText()).toBe('05:00');
            expect(await meter.innerText()).toMatch(/45[.,]5 \/ 50 kW/);
            expect(await page.locator('.vans-tag').innerText()).toMatch(/29[.,]9 kWh/);
            const hint = await page.locator('.outcome-hint').innerText();
            expect(hint).toContain('22:00');
            await capture(page, 'lost-default-' + width);
            await accessible(page);
            await enter();
            expect(await page.locator('.outcome-hint').innerText()).toBe(hint);
            expect(await slider.getAttribute('aria-valuetext')).toBe('22:00');
            await radios.nth(1).press('Space');
            await enter();
            await enter();
            expect(await meter.innerText()).toBe('36 / 30 kW');
            expect(await page.locator('.bakery-meter').getAttribute('data-over')).toBe('true');
            await accessible(page);
            if (width === 1440) {
              await capture(page, 'lost-30');
            }
            await enter();
            for (let i = 0; i < 3; i++) {
              await slider.press('ArrowLeft');
            }
            await radios.nth(3).press('Space');
            await enter();
            await enter();
            expect(await page.locator('.outcome-cause').innerText()).toContain(
              language === 'pl' ? 'miesiąc' : 'month',
            );
            expect(
              await page.locator('.outcome-row[data-state=no] .outcome-value').innerText(),
            ).toMatch(/11[\s,]000/);
            if (width === 1440) {
              await capture(page, 'lost-budget');
            }
            await enter();
            await radios.nth(2).press('Space');
            await enter();
            await enter();
            await page.locator('.outcome-verdict').waitFor();
            expect(await page.locator('.outcome-row[data-state=ok]').count()).toBe(3);
            if (width === 1440) {
              await capture(page, 'won-19-40');
            }
            await enter();
            await page.locator('.nurse-view').waitFor();
            await page.goBack();
            await pin.waitFor();
            expect(await page.locator('.case-entry[data-place=bakery]').innerText()).toContain(
              '★★★',
            );
            expect(errors).toEqual([]);
          },
        );
      },
      120000,
    );
  }
});
