// SPDX-FileCopyrightText: 2026 Kilovista contributors
// SPDX-License-Identifier: Apache-2.0

// @vitest-environment node
import outcome from '../../i18n/locales/en/outcome.json';
import { expect, test } from 'vitest';
import {
  launchBrowser,
  playPaused,
  skip,
  webUrl,
  withPage,
  errorsOf,
} from '../../integration/browser';
import { restoreYear } from './finished-year.test-support';
import { initialize } from '../../integration/consistency-support';
import type { Page } from 'playwright-core';
import english from '../../i18n/locales/en/world.json';
import polish from '../../i18n/locales/pl/world.json';
const { game, future: en } = english;

test.skipIf(!webUrl)(
  'enters from summer, inspects a dot and replans the same year',
  async () => {
    const browser = await launchBrowser();
    try {
      await withPage(
        browser,
        { viewport: { width: 1024, height: 768 }, reducedMotion: 'reduce' },
        async (page) => {
          await initialize(page, 'en');
          await page.addInitScript(() => {
            Math.random = () => 0;
          });
          const errors = errorsOf(page);
          await page.goto(new URL('/', webUrl).href);
          const click = (name: string) => page.getByRole('button', { name, exact: true }).click();
          await click(game.start);
          for (let season = 0; season < 4; season++) {
            await click(game.play);
            await page.locator('.game-panel[data-phase="result"] .game-entry').click();
          }
          await click(en.title);
          await page.getByRole('button', { name: /Insulation/ }).click();
          await page.emulateMedia({ reducedMotion: 'no-preference' });
          await playPaused(page, en.run);
          await skip(page, game.skip);
          const board = page.locator('.future[data-phase=result] .future-picker');
          await board.press('ArrowRight');
          await board.press('Enter');
          await page.getByRole('heading', { name: /Autumn · Day 5/ }).waitFor();
          await page.getByRole('slider').press('ArrowRight');
          await page.goBack();
          await board.waitFor();
          expect(await board.evaluate((el) => document.activeElement === el)).toBe(true);
          expect(await board.getAttribute('aria-label')).toContain('Day 5');
          await page.goBack();
          await page.locator('.future[data-phase=plan]').waitFor();
          await page.goForward();
          await board.waitFor();
          await page.goForward();
          await page.getByRole('heading', { name: /Autumn · Day 5/ }).waitFor();
          await click(en.back);
          await click(en.change);
          const tab = (name: string) => page.getByRole('tab', { name });
          await page
            .locator('.outcome-hint')
            .filter({ hasText: /upgrades for Estate B/ })
            .waitFor();
          expect(await tab('Estate B').getAttribute('aria-selected')).toBe('true');
          const marked = page.locator('.game-peaks [data-main=true]');
          expect(await marked.innerText()).toContain('Estate B');
          await tab('Estate A').click();
          expect(await marked.count()).toBe(1);
          const card = page.getByRole('button', { name: /Insulation/ });
          expect(await card.getAttribute('aria-pressed')).toBe('true');
          await click(en.refund);
          const refund = page.getByRole('button', { name: en.refund });
          expect(await refund.evaluate((el) => el === document.activeElement)).toBe(true);
          expect(await refund.getAttribute('aria-disabled')).toBe('true');
          expect(
            await page.getByRole('button', { name: /Insulation/ }).getAttribute('aria-pressed'),
          ).toBe('false');
          await click('100%');
          expect(await marked.count()).toBe(0);
          expect(await page.locator('.outcome-hint').isVisible()).toBe(true);
          await playPaused(page, en.run);
          await skip(page, game.skip);
          await board.waitFor();
          await click(en.change);
          await card.waitFor();
          await page.goBack();
          await page.getByRole('button', { name: en.title }).waitFor();
          await page.emulateMedia({ reducedMotion: 'reduce' });
          await restoreYear(page, 2);
          const buy = (name: string) =>
            page.getByRole('button', { name: new RegExp(name) }).click();
          await buy(game.C);
          await click('100%');
          const warning = page.getByText('Substation at 104%: a star is unlikely');
          await warning.waitFor();
          await tab('Substation').click();
          const batteryPreview = page
            .getByRole('button', { name: new RegExp(game.B) })
            .locator('.future-delta');
          await batteryPreview.filter({ hasText: /Substation 104 →/ }).waitFor();
          const prediction = (await batteryPreview.innerText()).split(' → ')[1]!;
          await buy(game.B);
          const station = page.locator('.game-peaks > div').filter({ hasText: 'Substation' });
          await station.getByText(prediction, { exact: true }).waitFor();
          await warning.waitFor({ state: 'hidden' });
          expect(await page.locator('.game-turn').innerText()).toBe(en.plan);
          await tab('Estate A').click();
          await buy(game.T);
          await buy(game.I);
          await tab('Estate B').click();
          await buy(game.I);
          await click(en.run);
          await page.locator('[data-safe="872"]').waitFor();
          await page.locator('.future-effects summary').click();
          await page.getByText('+0 · no effect').first().waitFor();
          expect(await page.getByText('+0 · no effect').count()).toBe(3);
          await click(en.change);
          await page.getByRole('button', { name: en.refund }).waitFor();
          expect(await tab('Substation').getAttribute('aria-selected')).toBe('true');
          const battery = page.getByRole('button', { name: new RegExp(game.B) });
          expect(await battery.getAttribute('aria-pressed')).toBe('true');
          await click(en.run);
          await page.locator('[data-safe="872"]').waitFor();
          await click(outcome.replay);
          await page.getByRole('button', { name: game.play, exact: true }).waitFor();
          expect(errors).toEqual([]);
        },
      );
    } finally {
      await browser.close();
    }
  },
  60000,
);

test.skipIf(!webUrl)(
  'keeps both settings above the warning on the five-card plan',
  async () => {
    const browser = await launchBrowser();
    try {
      for (const language of ['en', 'pl'] as const) {
        const copy = language === 'en' ? english : polish;
        await withPage(
          browser,
          { viewport: desktops[0], reducedMotion: 'reduce' },
          async (page) => {
            await initialize(page, language);
            await restoreYear(page, 2, copy.future.title);
            await checkPlanLayout(page);
            await page.getByRole('button', { name: copy.future.run }).click();
            await page.getByRole('button', { name: copy.future.change }).click();
            await page.getByRole('button', { name: copy.future.refund }).waitFor();
            await page
              .getByRole('tab', { name: copy.estateName.replace('{{estate}}', 'A') })
              .click();
            await page.locator('.outcome-hint').waitFor();
            expect(await page.locator('.future [role=tabpanel] button').count()).toBe(5);
            await checkPlanLayout(page);
          },
        );
      }
    } finally {
      await browser.close();
    }
  },
  60000,
);

const desktops = [
  { width: 1440, height: 900 },
  { width: 1024, height: 768 },
] as const;
async function checkPlanLayout(page: Page) {
  const panel = page.locator('.future[data-phase=plan]');
  await panel.locator('.game-turn em').waitFor();
  await panel.locator('[role=tabpanel] button').nth(4).waitFor();
  await panel.locator('.future-delta:empty').first().waitFor({ state: 'detached' });
  await page.evaluate(() => document.fonts.ready);
  for (const viewport of desktops) {
    await page.setViewportSize(viewport);
    const timers = await panel.locator('.game-controls fieldset').nth(1).boundingBox();
    const warning = await panel.locator('.game-turn').boundingBox();
    const play = await panel.locator('.game-entry').boundingBox();
    expect(timers!.y + timers!.height).toBeLessThanOrEqual(warning!.y);
    expect(play!.y + play!.height).toBeLessThanOrEqual(viewport.height);
    const overflow = await panel
      .locator('.game-body')
      .evaluate((body) => body.scrollHeight - body.clientHeight);
    expect(overflow).toBe(0);
  }
}
