// SPDX-FileCopyrightText: 2026 Kilovista contributors
// SPDX-License-Identifier: Apache-2.0
// @vitest-environment node

import type { Page } from 'playwright-core';
import { type ExpectStatic, test } from 'vitest';
import { launchBrowser, playback, webUrl, withPage } from '../integration/browser';

const labels = [
  '.district-tag:not([hidden])',
  '.district-tag[data-site] > :is(span:first-child,small,strong)',
  '.world-time',
  '.kv-clock time',
  '[data-minute]',
  '.game-chart time,.game-worst time,.world-next time',
  '.world-house-tag > bdi,.game-marker,.case-status b,.game-worst strong',
  '.game-days b',
  '.game-chart h3',
  '.game-chart .game-row',
  '.game-worst .game-row',
  '.game-panel h2',
  '.tutorial-panel .game-row strong',
  '.case-box',
  '.frost-tag',
  '.bay-tag',
  '.bay-tag strong',
  '.case-load strong,.case-panel h2',
  '.case-status',
  '.world-grid dd,.world-metrics dd',
  '.world-peak',
  '.district-warning',
  '.block-row strong',
  '.block-node',
  '.block-band > span',
  '.block-demand',
  '.block-limit',
  '.world-house-feeder',
  '.live-number',
].join(',');

// Bubble offsets are relative to the projected point during the camera flight.
// Size changes and movement of the contents relative to that point still count.
async function observe({ selector, free }: { selector: string; free: boolean }) {
  const play = document.querySelector<HTMLButtonElement>(free ? '.world-play' : '.game-entry')!;
  play.click();
  await new Promise(requestAnimationFrame);
  const elements = [...document.querySelectorAll(selector)].filter(
    (el) => el.getClientRects().length,
  );
  const rect = (el: Element) => {
    const { x, y, width, height } = el.getBoundingClientRect();
    const anchor = el.closest<HTMLElement>('.district-tag');
    if (!anchor) {
      return [x, y, width, height];
    }
    // The camera uses a translation in flight, then commits the final left/top.
    const [dx = '0', dy = '0'] = anchor.style.translate
      ? getComputedStyle(anchor).translate.split(' ')
      : [];
    const left = parseFloat(anchor.style.left || '0') + parseFloat(dx);
    const top = parseFloat(anchor.style.top || '0') + parseFloat(dy);
    if (!Number.isFinite(left) || !Number.isFinite(top)) {
      throw new Error('Invalid projected position: ' + anchor.style.cssText);
    }
    return [x - left, y - top, width, height];
  };
  const low = elements.map(rect);
  const high = elements.map(rect);
  function measure(el: Element, i: number) {
    const box = rect(el);
    const min = low[i]!,
      max = high[i]!;
    box.forEach((value, j) => {
      min[j] = Math.min(value, min[j]!);
      max[j] = Math.max(value, max[j]!);
    });
    if (!el.isConnected || max.some((v, j) => v - min[j]! > 0.5)) {
      errors.add(el.tagName + '.' + el.className + ' ' + min.join(',') + ' -> ' + max.join(','));
    }
  }
  const values = new Set<string>();
  const errors = new Set<string>();
  const clock = document.querySelector(free ? '.world-time' : '[data-phase=play]');
  const slider = document.querySelector<HTMLInputElement>('.world-time-track input');
  const playing = () =>
    free
      ? slider!.value !== slider!.max
      : clock!.isConnected && clock!.matches('[data-phase=play]');
  while (clock && playing()) {
    values.add(clock.textContent!);
    elements.forEach(measure);
    if (errors.size > 0) {
      break;
    }
    await new Promise(requestAnimationFrame);
  }
  return { count: elements.length, changes: values.size, errors: [...errors] };
}
async function check(page: Page, expect: ExpectStatic, free = false) {
  const result = await page.evaluate(observe, { selector: labels, free });
  expect(result.errors).toEqual([]);
  expect(result.count).toBeGreaterThan(2);
  expect(result.changes).toBeGreaterThan(5);
}
async function openSeason(page: Page) {
  await page.goto(webUrl);
  await page.locator('.game-entry').click();
  await page.locator('.game-shop').waitFor();
  await page.locator('.world-canvas[data-covered=false] canvas').waitFor();
}
async function nights(page: Page, expect: ExpectStatic) {
  await openSeason(page);
  await check(page, expect);
  await page.goto(webUrl);
  await page.locator('.case-entry').first().click();
  await page.locator('#night-start').waitFor();
  await page.locator('.world-house-tag:not([hidden])').waitFor();
  await page.locator('#night-start').fill('3');
  await check(page, expect);
}
async function residentCases(page: Page, expect: ExpectStatic) {
  for (const id of ['eight-cars', 'before-the-frost']) {
    await page.goto(new URL('/?case=' + id, webUrl).href);
    await page.locator('.case-view .world-canvas[data-covered=false] canvas').waitFor();
    await check(page, expect);
  }
}
async function freePlay(page: Page, expect: ExpectStatic) {
  for (const scene of ['district&night=100', 'estate', 'house', 'district&level=block&night=100']) {
    await page.goto(new URL('/?world=' + (scene === 'house' ? 'estate' : scene), webUrl).href);
    await page.locator('.world-canvas[data-covered=false] canvas').waitFor();
    if (scene === 'house') {
      await page.locator('#world-house').selectOption('2');
      await page.waitForTimeout(1200);
    }
    await page.locator('.world-time-track input').fill('0');

    await check(page, expect, true);
  }
}

// Every season ends with the longest trial title (sun and long trips).
async function fit(page: Page, expect: ExpectStatic) {
  await openSeason(page);
  await page.locator('.game-entry').click();
  await page.locator('.game-chart').waitFor();
  const result = await page.evaluate(async () => {
    const body = document.querySelector<HTMLElement>('.game-body')!;
    const button = document.querySelector('.game-entry')!;
    const times = [...body.querySelectorAll('.game-chart time')];
    const last = body.querySelector('.game-days b:last-child')!;
    let overflow = -Infinity,
      clearance = Infinity,
      longest = false;
    while (body.isConnected) {
      longest ||= last.matches('[data-check=live]');
      overflow = Math.max(overflow, body.scrollHeight - body.clientHeight);
      for (const time of times) {
        const rect = time.getBoundingClientRect();
        clearance = Math.min(
          clearance,
          rect.height ? button.getBoundingClientRect().top - rect.bottom : -1,
        );
      }
      await new Promise(requestAnimationFrame);
    }
    return { overflow, clearance, longest, times: times.length };
  });
  expect(result.longest).toBe(true);
  expect(result.times).toBe(2);
  expect(result.overflow).toBe(0);
  expect(result.clearance).toBeGreaterThan(0);
}
const screens = [
  [1440, 900, residentCases],
  [390, 844, residentCases],
  [1024, 768, residentCases],
  [1440, 900, nights],
  [390, 844, nights],
  [1024, 768, nights],
  [1440, 900, fit],
  [1280, 800, fit],
  [1024, 768, fit],
] as const;
for (const [width, height, run] of screens) {
  for (const language of ['pl', 'en']) {
    test.runIf(playback).concurrent(
      (run === fit ? 'trial fit ' : run === residentCases ? 'case geometry ' : 'live geometry ') +
        language +
        ' ' +
        width,
      async ({ expect }) => {
        expect.hasAssertions();
        const browser = await launchBrowser();
        try {
          await withPage(
            browser,
            { viewport: { width, height }, reducedMotion: 'no-preference' },
            async (page) => {
              await page.addInitScript(
                (lang) => localStorage.setItem('kilovista.language', lang),
                language,
              );
              await run(page, expect);
              if (run === nights) {
                await freePlay(page, expect);
              }
            },
          );
        } finally {
          await browser.close();
        }
      },
      300000,
    );
  }
}
test.runIf(webUrl)(
  'running digits keep their width in a fallback font',
  async ({ expect }) => {
    const browser = await launchBrowser();
    try {
      await withPage(browser, { reducedMotion: 'reduce' }, async (page) => {
        await page.goto(new URL('/?case=before-the-frost', webUrl).href);
        await page.locator('.case-panel .game-entry').click();
        await page.locator('.case-load').waitFor();
        const widths = await page
          .locator('.case-panel h2 [data-minute], .case-load strong')
          .evaluateAll((elements) =>
            elements.map((el) =>
              ['11:11', '18:36'].map((digits) => {
                const copy = el.cloneNode() as HTMLElement;
                Object.assign(copy.style, { fontFamily: 'Arial', position: 'absolute' });
                copy.textContent = digits;
                el.after(copy);
                const { width } = copy.getBoundingClientRect();
                copy.remove();
                return width;
              }),
            ),
          );
        expect(widths.length).toBe(2);
        for (const [narrow, wide] of widths) {
          expect(narrow).toBe(wide);
        }
      });
    } finally {
      await browser.close();
    }
  },
  30000,
);
