// SPDX-FileCopyrightText: 2026 Kilovista contributors
// SPDX-License-Identifier: Apache-2.0

// @vitest-environment node
import type { Page } from 'playwright-core';
import { decode } from './year-code';
import polishOutcome from '../../i18n/locales/pl/outcome.json';
import outcome from '../../i18n/locales/en/outcome.json';
import { expect, test } from 'vitest';
import { launchBrowser, webUrl, withPage, errorsOf } from '../../integration/browser';
import { initialize } from '../../integration/consistency-support';
import en from '../../i18n/locales/en/world.json';
import pl from '../../i18n/locales/pl/world.json';

for (const language of ['en', 'pl'] as const) {
  test.skipIf(!webUrl)(
    'saved year, advice and code in ' + language,
    async () => {
      const browser = await launchBrowser();
      const viewport =
        language === 'en' ? { width: 1440, height: 900 } : { width: 390, height: 844 };
      try {
        await withPage(browser, { viewport, reducedMotion: 'reduce' }, async (page) => {
          await initialize(page, language);
          page.setDefaultTimeout(9000);
          await page.addInitScript(() => {
            Math.random = () => 6.5 / 2147483647;
            let text = '';
            Object.defineProperty(navigator, 'clipboard', {
              value: {
                writeText: (s: string) => {
                  text = s;
                  return Promise.resolve();
                },
                readText: () => Promise.resolve(text),
              },
            });
          });
          const errors = errorsOf(page);
          const { years: y, future: f, game: g } = language === 'en' ? en : pl;
          const click = (name: string) => page.getByRole('button', { name, exact: true }).click();
          const start = async () => {
            await page.goto(new URL('/', webUrl).href);
          };
          const list = () => page.locator('.case-menu .my-years').first().click();
          const card = () => page.locator('.year-card button').first().click();
          await start();
          await click(g.start);
          for (let i = 0; i < 4; i++) {
            await click(g.play);
            await page.locator('.game-panel[data-phase="result"] .game-entry').click();
          }
          await click(f.title);
          await click(f.run);
          await page.getByText(y.saved).waitFor();
          const score = async () =>
            Number(await page.locator('[data-safe]').getAttribute('data-safe'));
          const before = await score();
          await start();
          await list();
          await card();
          await page.locator('.year-field canvas').waitFor();
          const focused = async (selector: string) =>
            expect(
              await page.locator(selector).evaluate((el) => el === document.activeElement),
            ).toBe(true);
          await click(y.edit);
          const input = page.getByLabel(y.rename);
          await input.fill('Tab test');
          await input.press('Tab');
          await focused('.year-pencil');
          await click(y.edit);
          await input.fill('My test');
          await input.press('Enter');
          await focused('.year-pencil');
          await click(y.edit);
          await input.fill('Browser Back 01234567890');
          await page.goBack();
          await page.getByText('Browser Back 01234567890').waitFor();
          await card();
          await layout(page);
          await click(y.watch);
          const dayTitle = page.locator('.future[data-phase=day] h2');
          await page.getByRole('slider').waitFor();
          const day = await dayTitle.innerText();
          await click(f.back);
          await page.locator('.year-field').waitFor();
          await page.goForward();
          await page.getByRole('slider').waitFor();
          expect(await dayTitle.innerText()).toBe(day);
          await click(f.back);
          await page.route(
            '**/rivals/advice',
            async (route) => {
              await page.waitForTimeout(300);
              await route.fulfill({ json: { version: 'wrong' } });
            },
            { times: 1 },
          );
          await click(y.help);
          await page.getByText(y.wait).waitFor();
          await focused('.years .game-entry');
          await page.getByText(y.retry).waitFor();
          await focused('.years .game-entry');
          await click(y.help);
          await page.locator('.outcome-hint').filter({ hasText: /198/ }).waitFor();
          await layout(page);
          await relaunch(page, language);
          await page.locator('.years .game-entry').click();
          await page.locator('fieldset[data-advice=true] button').last().click();
          await click(f.run);
          expect(await score()).toBe(before + 198);
          await page.evaluate(() => history.go(-3));
          await page.getByText(y.help).waitFor();
          await page.getByText('Browser Back 01234567890').waitFor();
          await click(y.copy);
          const code = await page.evaluate(() => navigator.clipboard.readText());
          expect(code).toHaveLength(19);
          expect(decode(code)?.finale.timers).toBe('spread');
          await click(y.delete);
          await page.getByText(y.empty).waitFor();
          await page.goForward();
          await page.getByText(y.empty).waitFor();
          await page.goBack();
          await click(y.enter);
          await focused('form input');
          await page.locator('form input').press('Escape');
          await focused('.year-enter');
          await click(y.enter);
          await page.locator('form input').fill(code);
          await click(y.load);
          await page.getByText(y.code).waitFor();
          await focused('.year-enter');
          await page.evaluate(() => {
            Math.random = () => 0;
          });
          await page.goBack();
          await click(g.start);
          for (let i = 0; i < 4; i++) {
            await click(g.play);
            await page.locator('.game-panel[data-phase="result"] .game-entry').click();
          }
          await click(f.title);
          await click(f.run);
          await page.getByText(y.saved).waitFor();
          await start();
          await list();
          await page.locator('.year-card').first().waitFor();
          await page.evaluate(() => {
            const key = 'kilovista.years';
            const rows = JSON.parse(localStorage.getItem(key)!) as { name: string }[];
            rows.forEach((row, i) => {
              row.name = 'Riverside Riverside 000' + i;
            });
            localStorage.setItem(key, JSON.stringify(rows));
          });
          await page.reload();
          const box = page.locator('.year-card input').first();
          const rect = (await box.boundingBox())!;
          const x = rect.x + 22,
            yPos = rect.y + 22;
          for (const [dx, dy] of [
            [120, 0],
            [0, 70],
            [0, -30],
          ] as const) {
            await page.mouse.move(x + dx, yPos + dy);
            await page.mouse.move(x, yPos, { steps: 10 });
            await page.mouse.click(x, yPos);
            expect(await box.isChecked()).toBe(dy !== 70);
          }
          await page.locator('.year-card input').nth(1).check();
          await layout(page);
          await click(y.compare);
          await page.locator('.rival-key').waitFor();
          await layout(page);
          expect(await page.evaluate(() => document.body.scrollWidth)).toBeLessThanOrEqual(
            viewport.width,
          );
          await page.reload();
          await card();
          await page.locator('.year-field').waitFor();
          await click(y.title);
          await page.locator('.year-card').first().waitFor();
          await card();
          await page.locator('.year-field').waitFor();
          await page.reload();
          await card();
          await page.locator('.year-field').waitFor();
          await click(y.title);
          await page.locator('.year-card').first().waitFor();
          await click((language === 'en' ? en : pl).cases.start);
          await page.locator('.my-years').first().waitFor();
          await page.reload();
          await page.goForward();
          await page.locator('.year-card').first().waitFor();
          expect(errors).toEqual([]);
        });
      } finally {
        await browser.close();
      }
    },
    120000,
  );
}

async function layout(page: Page) {
  await page.locator('.years .game-entry').waitFor();
  const initial = page.viewportSize()!;
  for (const [width, height] of [
    [1440, 900],
    [1280, 720],
    [1024, 768],
    [390, 844],
    [390, 664],
    [375, 667],
    [1440, 700],
  ] as const) {
    await page.setViewportSize({ width, height });
    const metrics = await page.locator('.years').evaluate(async (panel) => {
      await new Promise(requestAnimationFrame);
      const button = panel.querySelector('.game-entry')!.getBoundingClientRect();
      const scores = [...panel.querySelectorAll('.rival-score strong')];
      return {
        fits: [panel, document.documentElement].every(
          (e) => e.scrollWidth <= e.clientWidth && e.scrollHeight <= e.clientHeight,
        ),
        visible: button.top >= 0 && button.bottom <= innerHeight + 1,
        digits: scores.every(
          (score) => score.clientHeight <= parseFloat(getComputedStyle(score).lineHeight) + 1,
        ),
      };
    });
    expect({ width, height, ...metrics }).toEqual({
      width,
      height,
      fits: true,
      visible: true,
      digits: true,
    });
  }
  await page.setViewportSize(initial);
}

async function relaunch(page: Page, language: 'en' | 'pl') {
  const { future, game, rival, years } = language === 'en' ? en : pl;
  const button = (name: string) => page.getByRole('button', { name, exact: true });
  const play = async () => {
    await page.locator('.years .game-entry').click();
    await button(future.run).click();
    await button((language === 'pl' ? polishOutcome : outcome).replay).waitFor();
  };
  const newYear = async () => {
    await button((language === 'pl' ? polishOutcome : outcome).replay).click();
    await button(game.play).waitFor();
  };
  await play();
  await newYear();
  await page.goForward();
  await page.goForward();
  await button(game.play).waitFor();
  await page.evaluate(() => history.go(-2));
  await page.waitForFunction(() => !history.state.stage);
  await button(game.end).click();
  await button(years.watch).click();
  await page.getByRole('slider').waitFor();
  await page.goBack();
  await button(years.watch).waitFor();
  await page.goForward();
  await page.getByRole('slider').waitFor();
  await page.goBack();
  await play();
  await newYear();
  await button(game.end).click();
  await play();
  await button(rival.challenge).click();
  await button(rival.cancel).click();
  await button(future.change).click();
  await button(future.refund).waitFor();
  await page.evaluate(() => history.go(-2));
  await button(years.watch).waitFor();
}

test.skipIf(!webUrl)(
  'enters a first year by code and returns from a reloaded archive and race',
  async () => {
    const browser = await launchBrowser();
    try {
      await withPage(
        browser,
        { viewport: { width: 1024, height: 768 }, reducedMotion: 'reduce' },
        async (page) => {
          await initialize(page, 'en');
          const { years: y, future: f, rival, game } = en;
          const button = (name: string) => page.getByRole('button', { name, exact: true });
          const card = page.locator('.year-card button');
          await page.goto(new URL('/', webUrl).href);
          await button(y.title).click();
          await page.getByText(y.empty).waitFor();
          await button(y.enter).click();
          await page.locator('form input').fill('3AKN-7RT9-WMQR-SSTR');
          await button(y.load).click();
          await page.getByText(y.code).waitFor();
          await page.reload();
          await card.click();
          await page.locator('.year-field').waitFor();
          await page.goBack();
          await card.waitFor();
          await page.goBack();
          await button(game.start).waitFor();
          await page.goForward();
          await card.waitFor();
          await page.goForward();
          await page.locator('.year-field').waitFor();
          await page.reload();
          await card.waitFor();
          await button(en.cases.start).click();
          await button(y.title + ' · 1').click();
          await card.click();
          await button(y.help).click();
          await button(rival.try).click();
          await button(f.run).click();
          await button(rival.challenge).click();
          await button(rival.cancel).waitFor();
          await page.reload();
          await button(rival.cancel).click();
          await button(game.end).click();
          await card.click();
          await button(y.title).click();
          await card.waitFor();
          expect(await page.evaluate(() => history.state.screen)).toBe('years');
        },
      );
    } finally {
      await browser.close();
    }
  },
  120000,
);

test.skipIf(!webUrl).each(['list', 'game'])(
  'Forward discards a previous finale after reloading the %s',
  async (route) => {
    const browser = await launchBrowser();
    try {
      await withPage(browser, { reducedMotion: 'reduce' }, async (page) => {
        page.setDefaultTimeout(6000);
        await initialize(page, 'en');
        const { years, game, future } = en;
        const button = (name: string) => page.getByRole('button', { name, exact: true });
        await page.goto(new URL('/', webUrl).href);
        await button(years.title).click();
        await button(years.first).click();
        for (let i = 0; i < 4; i++) {
          await button(game.play).click();
          await page.locator('.game-panel[data-phase="result"] .game-entry').click();
        }
        await button(future.title).click();
        await button(future.run).click();
        await page.getByText(years.saved).waitFor();
        await page.goBack();
        await page.goBack();
        if (route === 'game') {
          await page.reload();
          await button(game.start).waitFor();
        }
        await page.goBack();
        await page.locator('.year-card').waitFor();
        if (route === 'list') {
          await page.reload();
          await page.locator('.year-card').waitFor();
        }
        for (const stage of [undefined, 'plan', 'result']) {
          await page.goForward();
          expect(await page.evaluate(() => history.state.stage)).toBe(stage);
        }
        await button(game.start).or(button(game.play)).waitFor();
        expect(await page.locator('[data-safe]').count()).toBe(0);
      });
    } finally {
      await browser.close();
    }
  },
  30000,
);
