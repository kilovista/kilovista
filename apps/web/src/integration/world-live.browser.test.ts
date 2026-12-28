// SPDX-FileCopyrightText: 2026 Kilovista contributors
// SPDX-License-Identifier: Apache-2.0
// @vitest-environment node

import { expect, test } from 'vitest';
import type { WorldDay } from '../api/client';
import copy from '../i18n/locales/en/world.json';
import { launchBrowser, webUrl, withPage } from './browser';
import { initialize } from './consistency-support';

test.skipIf(!webUrl)(
  'updates Riverside objectives from the live day',
  async () => {
    const browser = await launchBrowser();
    try {
      await withPage(browser, { reducedMotion: 'reduce' }, async (page) => {
        await initialize(page, 'en');
        const submissions: string[] = [];
        page.on('request', (request) => {
          if (request.method() === 'POST') {
            submissions.push(request.url());
          }
        });
        await page.goto(new URL('/?world=district&night=100', webUrl).href);
        await page.getByRole('slider', { name: copy.timeline }).fill('40');
        const goals = page.locator('.district-goals');
        expect(await goals.locator('[data-met=false]').innerText()).toContain(copy.limit);
        const liveDay = page.waitForResponse(
          (response) =>
            response.url().endsWith('/api/v1/world/days/75-coordinated-50') && response.ok(),
        );
        await page.getByRole('slider', { name: copy.share }).fill('75');
        await page.getByRole('button', { name: copy.COORDINATED }).click();
        await page.getByRole('group', { name: copy.batteries }).getByText('50%').click();
        const { substationRatio } = (await (await liveDay).json()) as WorldDay;
        await page.getByText(copy.comparison.replace('{{cheapStart}}', '22:00')).waitFor();
        await page.getByText(copy.updating).waitFor({ state: 'hidden' });
        expect(await page.getByText(copy.unavailable).count()).toBe(0);
        const tile = page.getByRole('meter', { name: copy.station });
        const reading = await tile.getAttribute('aria-valuetext');
        expect(reading).toMatch(/^\d+\.\d%$/);
        expect(reading).toBe(
          new Intl.NumberFormat('en', {
            style: 'percent',
            minimumFractionDigits: 1,
            maximumFractionDigits: 1,
          }).format(substationRatio[40]!),
        );
        expect(await goals.locator('[data-met=true]').count()).toBe(2);
        expect(submissions).toEqual([]);
      });
    } finally {
      await browser.close();
    }
  },
  30000,
);
