// SPDX-FileCopyrightText: 2026 Kilovista contributors
// SPDX-License-Identifier: Apache-2.0

// @vitest-environment node
import type { Page } from 'playwright-core';
import { expect, test } from 'vitest';
import { launchBrowser, playPaused, skip, webUrl, withPage } from '../../integration/browser';
import { initialize } from '../../integration/consistency-support';
import en from '../../i18n/locales/en/world.json';
import pl from '../../i18n/locales/pl/world.json';

// Estate B's battery face in the focused 1440 × 900 winter scene.
/** One screenshot takes more than a second without a graphics card. */
const slow = { timeout: 10000 };

async function barPixels(page: Page) {
  const png = await page.screenshot({ clip: { x: 566, y: 325, width: 75, height: 70 } });
  return page.evaluate(
    async (data) => {
      const image = new Image();
      image.src = data;
      await image.decode();
      const ctx = document.createElement('canvas').getContext('2d')!;
      ctx.drawImage(image, 0, 0);
      const pixels = ctx.getImageData(0, 0, image.width, image.height).data;
      let bars = 0;
      for (let i = 0; i < pixels.length; i += 4) {
        if (Math.abs(pixels[i]! - 56) < 4 && pixels[i + 1]! > 250 && pixels[i + 2]! > 180) {
          bars++;
        }
      }
      return bars;
    },
    'data:image/png;base64,' + png.toString('base64'),
  );
}

async function checkFit(page: Page, previous: string) {
  for (const [width, height] of [
    [1440, 900],
    [1024, 768],
    [390, 844],
  ] as const) {
    await page.setViewportSize({ width, height });
    const size = await page.locator('.outcome-cause').evaluate((cause, old) => {
      const body = cause.closest<HTMLElement>('.game-body')!;
      const panel = body.closest<HTMLElement>('.game-panel')!;
      const text = cause.textContent;
      const bounds = panel.getBoundingClientRect();
      const overflow = Math.max(
        body.scrollHeight - body.clientHeight,
        body.scrollWidth - body.clientWidth,
        bounds.bottom - innerHeight,
        bounds.right - innerWidth,
        -bounds.left,
        -bounds.top,
      );
      cause.textContent = old;
      const delta = bounds.height - panel.getBoundingClientRect().height;
      const line = cause.getBoundingClientRect().height;
      cause.textContent = text;
      return { delta, line, overflow };
    }, previous);
    expect(size.overflow).toBeLessThanOrEqual(1);
    expect(size.delta).toBeLessThanOrEqual(width === 390 ? size.line + 1 : 1);
  }
}

test.skipIf(!webUrl).each(['en', 'pl'] as const)(
  'winter battery replay in %s',
  async (lang) => {
    const browser = await launchBrowser();
    try {
      await withPage(browser, { viewport: { width: 1440, height: 900 } }, async (page) => {
        await initialize(page, lang);
        const copy = lang === 'en' ? en : pl;
        const { game } = copy;
        await page.goto(new URL('/', webUrl).href);
        const click = (name: string) => page.getByRole('button', { name, exact: true }).click();
        await click(game.start);
        const ready = () => page.locator('.game-panel[data-phase=plan][aria-busy=false]').waitFor();
        async function buy(site: string, item: string) {
          await ready();
          const name = copy.estateName.replace('{{estate}}', site);
          await page.getByRole('tab', { name }).click();
          await page.getByRole('tabpanel').getByRole('button', { name: item }).click();
          await ready();
        }
        async function play() {
          await playPaused(page, game.play);
          await skip(page, game.skip);
          await page.locator('.game-panel[data-phase=result] .game-entry').waitFor();
        }
        await buy('A', game.B);
        await buy('B', game.B);
        await play();
        await page.locator('.game-panel .game-entry').click();
        await buy('A', game.C);
        await play();
        const sentence =
          lang === 'en'
            ? 'The battery in Estate B was empty from 21:15.'
            : 'Magazyn na Osiedlu B był pusty od 21:15.';
        const cause = await page.locator('.outcome-cause').innerText();
        expect(cause.replaceAll('\u00a0', ' ')).toBe(sentence);
        const slider = page.getByRole('slider', { name: game.moment });
        const marker = page.locator('.district-projection [data-site=B]').getByRole('img');
        const label = (n: number) => copy.game.reason.charged.replace('{{charge}}', String(n));
        expect(await slider.getAttribute('aria-valuetext')).toBe('22:00');
        await marker.and(page.getByLabel(label(0))).waitFor();
        await page.locator('.district-projection[data-settled=true]').waitFor();
        await expect.poll(() => barPixels(page), slow).toBeLessThan(10);
        await slider.press('Home');
        expect(await slider.getAttribute('aria-valuetext')).toBe('20:00');
        expect(await marker.getAttribute('aria-label')).toBe(label(28));
        await expect.poll(() => barPixels(page), slow).toBeGreaterThan(40);
        await checkFit(
          page,
          game.campaign.estate.replace('{{site}}', 'B').replace('{{time}}', '22:00'),
        );
      });
    } finally {
      await browser.close();
    }
  },
  60000,
);
