// SPDX-FileCopyrightText: 2026 Kilovista contributors
// SPDX-License-Identifier: Apache-2.0

import copy from '../../apps/web/src/i18n/locales/en/world.json' with { type: 'json' };
const { game, future, years, rival } = copy;

export async function year(page, selected, shot) {
  const click = (name) => page.getByRole('button', { name, exact: true }).click();
  const buy = (item) =>
    page.getByRole('tabpanel').getByRole('button').filter({ hasText: item }).click();
  const home = new URL('/', page.url()).href;
  const advance = async () => {
    await click(game.play);
    await page.locator('.game-panel[data-phase=result] .game-entry').click();
  };
  if ([...selected].some((key) => key.startsWith('season-'))) {
    await season();
    await page.goto(home);
  }
  const tab = (name) => page.getByRole('tab', { name }).click();
  async function finish(item) {
    await click(game.start);
    if (item) {
      await buy(item);
    }
    for (let i = 0; i < 4; i++) {
      await advance();
    }
    await click(future.title);
    await upgrades(item === game.B);
    await click(future.run);
    await page.getByText(years.saved).waitFor();
    await page.locator('.future-board canvas').waitFor();
  }

  async function upgrades(insulate) {
    await click('100%');
    await buy(game.C);
    if (insulate) {
      await buy(game.T);
      await buy(future.W);
    }
    await tab('Estate B');
    await buy(game.T);
    await buy(game.C);
    if (insulate) {
      await buy(future.W);
    }
    await tab('Substation');
    await buy(game.B);
  }

  const saveYears = selected.has('my-years');
  await results();

  async function results() {
    await duel();
    if (saveYears) {
      await finish(game.I);
      await click(game.end);
    }
    if (selected.has('finale') || saveYears) {
      await winningYear();
    }
  }
  async function winningYear() {
    await finish(game.B);
    await shot('finale');
    if (saveYears) {
      await savedYears();
    }
  }
  async function duel() {
    if (!selected.has('rival') && !saveYears) {
      return;
    }
    await finish();
    if (selected.has('rival')) {
      await click(rival.challenge);
      await page.locator('.rival-key').waitFor({ timeout: 150000 });
      await shot('rival');
      await click(rival.back);
    }
    await click(game.end);
  }

  async function savedYears() {
    await click(game.end);
    await page.locator('.case-menu .my-years').first().click();
    await page.locator('.year-card').nth(2).waitFor();
    for (const [index, name] of ['Community battery', 'Smart inverters', 'Night shift'].entries()) {
      await page.locator('.year-card button').nth(index).click();
      await click(years.edit);
      const input = page.getByLabel(years.rename);
      await input.fill(name);
      await input.press('Enter');
      await page.goBack();
      await page.getByText(name, { exact: true }).waitFor();
    }
    await shot('my-years');
  }

  async function season() {
    await click(game.start);
    await buy(game.B);
    await page.locator('#tab-B').click();
    await buy(game.T);
    await advance();
    await buy(game.C);
    await click('100%');
    await page.getByText('22–02', { exact: false }).last().click();
    await page.locator('.game-panel[aria-busy=false]').waitFor();
    await shot('season-plan');
    if (selected.has('season-play')) {
      await page.emulateMedia({ reducedMotion: 'no-preference' });
      await page.clock.install();
      await page.clock.pauseAt(new Date(await page.evaluate(() => Date.now() + 900)));
      await page.getByRole('button', { name: game.play, exact: true }).press('Enter');
      await page.locator('[data-phase=play]').waitFor();
      for (let i = 0; i < 10; i++) {
        await page.clock.fastForward(100);
      }
      await page.locator('.game-chart').waitFor();
      await shot('season-play');
      await page.clock.resume();
      await click(game.skip);
      await page.clock.runFor(900);
      await page.emulateMedia({ reducedMotion: 'reduce' });
    } else {
      await click(game.play);
    }
    await page.locator('[data-phase=result]').waitFor();
    await shot('season-result');
  }
}
