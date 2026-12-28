// SPDX-FileCopyrightText: 2026 Kilovista contributors
// SPDX-License-Identifier: Apache-2.0

import type { Locator, Page } from 'playwright-core';
import { expect } from 'vitest';
import { pageWidth } from './browser';

type Language = 'en' | 'pl';
const sizes = [
  { name: 'desktop', viewport: { width: 1440, height: 1000 } },
  { name: 'narrow', viewport: { width: 375, height: 812 }, isMobile: true, hasTouch: true },
] as const;
export const matrix = (['en', 'pl'] as const).flatMap((language) =>
  sizes.map((size) => ({ language, size })),
);
export async function initialize(page: Page, language: Language) {
  await page.addInitScript((value) => localStorage.setItem('kilovista.language', value), language);
}

async function inViewport(page: Page, locator: Locator) {
  await locator.waitFor();
  const box = await locator.boundingBox();
  expect(box, 'meaningful first-viewport target is rendered').not.toBeNull();
  expect(box!.y).toBeGreaterThanOrEqual(0);
  expect(box!.x).toBeGreaterThanOrEqual(-1);
  expect(
    box!.y + box!.height,
    `${locator.toString()} must fit the first viewport`,
  ).toBeLessThanOrEqual(page.viewportSize()!.height);
  expect(box!.x + box!.width).toBeLessThanOrEqual(page.viewportSize()!.width + 1);
}

export async function assertShell(
  page: Page,
  targets: readonly string[],
  options: {
    start?: boolean;
  } = {},
) {
  await page.evaluate(() => document.fonts.ready);
  await page.locator('.world-scene-loading').waitFor({ state: 'hidden' });
  await page.evaluate(() => window.scrollTo(0, 0));
  expect(await page.locator('.kv-header:visible').count()).toBe(1);
  expect(await page.getByRole('banner').count()).toBe(1);
  expect(await page.getByRole('main').count()).toBe(1);
  expect(await page.locator('main:visible').count()).toBe(1);
  expect(await page.locator('h1:visible').count()).toBe(1);
  expect(await page.locator('.kv-back-link:visible').count()).toBe(options.start ? 0 : 1);
  const skip = page.locator('.kv-header:visible .kv-skip-link');
  const href = await skip.getAttribute('href');
  expect(href).toMatch(/^#[\w-]+$/);
  expect(await page.locator(href!).count()).toBe(1);

  expect(await pageWidth(page)).toBeLessThanOrEqual(page.viewportSize()!.width);
  const displayedClock = await page.locator('.kv-header:visible').innerText();
  expect(displayedClock).not.toMatch(/\b(?:AM|PM|UTC)\b/);
  const defaultLinks = await page
    .locator('a:visible')
    .evaluateAll((links) =>
      links
        .filter((link) =>
          ['rgb(0, 0, 238)', 'rgb(85, 26, 139)'].includes(getComputedStyle(link).color),
        )
        .map((link) => ({ text: link.textContent, href: link.getAttribute('href') })),
    );
  expect(defaultLinks).toEqual([]);
  const clock = page.locator('.kv-header:visible .kv-clock time');
  expect(await clock.count()).toBe(1);
  const zone = 'Europe/Warsaw';
  expect(await page.locator('.kv-header:visible .kv-clock').innerText()).toBe(
    await clock.innerText(),
  );
  const clockText = await clock.innerText();
  const instant = await clock.getAttribute('datetime');
  expect(instant).not.toBeNull();
  const expected = new Intl.DateTimeFormat('en-GB', {
    timeZone: zone,
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).format(new Date(instant!));
  expect(clockText).toBe(expected);
  for (const selector of targets) {
    await inViewport(page, page.locator(`${selector}:visible`).first());
  }
}
export async function assertSkipFocus(page: Page) {
  const skip = page.locator('.kv-header:visible .kv-skip-link');
  const href = await skip.getAttribute('href');
  await skip.focus();
  await skip.press('Enter');
  expect(await page.evaluate(() => document.activeElement?.id)).toBe(href!.slice(1));
}
