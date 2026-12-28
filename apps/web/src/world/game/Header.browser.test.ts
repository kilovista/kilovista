// SPDX-FileCopyrightText: 2026 Kilovista contributors
// SPDX-License-Identifier: Apache-2.0

// @vitest-environment node
import { expect, test } from 'vitest';
import type { Page } from 'playwright-core';
import { launchBrowser, webUrl, withPage, pageWidth, errorsOf } from '../../integration/browser';
import { initialize } from '../../integration/consistency-support';
import en from '../../i18n/locales/en/world.json';
import pl from '../../i18n/locales/pl/world.json';

const desktop = { width: 1440, height: 900 };
async function dimensions(page: Page) {
  return page
    .locator('.header-exit,.settings-trigger')
    .first()
    .evaluate((el) => {
      const s = getComputedStyle(el);
      return [s.backgroundColor, s.border, s.color, s.borderRadius, s.height];
    });
}

async function look(page: Page) {
  return page.locator('.kv-header :is(.kv-place, h1, svg, a, button)').evaluateAll((nodes) =>
    nodes.map((node) => {
      const { fontSize, fontWeight, color } = getComputedStyle(node);
      return [node.tagName, fontSize, fontWeight, color];
    }),
  );
}

function measureHeader(el: Element) {
  const rect = el.getBoundingClientRect();
  const brand = el.querySelector('.kv-brand')!;
  const logo = brand.getBoundingClientRect();
  const style = getComputedStyle(brand);
  const controls = Array.from(el.querySelectorAll('button')).filter((c) => c.offsetWidth);
  const outside = Array.from(el.querySelectorAll('*:not(.kv-skip-link)'))
    .filter((child) => {
      const r = child.getBoundingClientRect();
      return (
        r.width &&
        (r.left < rect.left - 0.5 ||
          r.top < rect.top - 0.5 ||
          r.right > rect.right + 0.5 ||
          r.bottom > rect.bottom + 0.5)
      );
    })
    .map((c) => [innerWidth, c.getBoundingClientRect().right, c.outerHTML.slice(0, 100)]);
  const boxes = (selector: string) =>
    Array.from(el.querySelectorAll(selector))
      .map((n) => n.getBoundingClientRect())
      .filter((r) => r.width && r.height);
  const position = (r: DOMRect) => [r.x, r.y, r.width, r.height];
  const place = el.querySelector('.kv-place')!;
  const font = getComputedStyle(place);
  const actions = el.querySelector('.kv-actions')!;
  const language = boxes('.settings-trigger');
  const exit = boxes('.header-exit');
  const divider = boxes('.kv-divider');
  return {
    typography: [font.fontWeight, font.letterSpacing, font.color],
    groups: {
      logo: [position(logo)],
      language: language.map(position),
      exit: language.length ? exit.map(position) : [],
      loneExit: language.length ? [] : exit.map(position),
      gap: exit.flatMap((e) => language.map((l) => [l.left - e.right])),
      actions: [
        [
          parseFloat(getComputedStyle(actions).columnGap),
          parseFloat(getComputedStyle(el).columnGap),
        ],
      ],
      beforeExit: exit.map((e) => [e.x - actions.getBoundingClientRect().x]),
      clock: boxes('.kv-clock time').map(position),
      icons: boxes('svg').map((r) => [r.width, r.height]),
      divider: divider.slice(0, 1).map((r) => [r.x]),
      heights:
        innerWidth < 900
          ? []
          : boxes('.kv-divider,.kv-figures>b,.kv-figures>div>span,.year-heading').map((r) => [
              r.height,
            ]),
      place:
        innerWidth < 900
          ? []
          : boxes('.kv-place').map((r) => [r.x, r.y + r.height / 2, parseFloat(font.fontSize)]),
    },
    height: rect.height,
    size: style.fontSize,
    weight: style.fontWeight,
    outside,
    right: controls.at(-1)!.getBoundingClientRect().right,
    buttons: controls.every((c) => c.offsetHeight === 44 && c.offsetWidth >= 44),
  };
}
function checkControls(metrics: ReturnType<typeof measureHeader>, screen: string, width: number) {
  const campaign = screen === 'campaign' || screen === 'result';
  const hasExit = !['welcome', 'start', 'free', 'house', 'block', 'estate'].includes(screen);
  expect([...metrics.groups.exit, ...metrics.groups.loneExit]).toHaveLength(hasExit ? 1 : 0);
  expect(metrics.groups.language).toHaveLength(campaign && width < 500 ? 0 : 1);
}
function checkHeader(
  metrics: ReturnType<typeof measureHeader>,
  screen: string,
  width: number,
  height: number,
) {
  expect(metrics.outside).toEqual([]);
  expect(metrics.buttons).toBe(true);
  expect(metrics.right).toBeCloseTo(width - 16, 0);
  expect(metrics.height).toBeCloseTo(
    width < 900 ? 48 : Math.min(56, Math.max(48, height * 0.0645)),
    0,
  );
  expect(metrics.size).toBe(width >= 1350 ? '30px' : '24px');
  expect(metrics.weight).toBe('700');
  expect(metrics.groups.logo[0]![0]).toBe(16);
  checkControls(metrics, screen, width);
  expect(metrics.groups.divider).toHaveLength(width >= 900 ? 1 : 0);
  expect(metrics.typography).toEqual(['700', 'normal', 'rgb(18, 210, 245)']);
  expect(metrics.groups.place).toHaveLength(width >= 900 ? 1 : 0);
}

function compareWindow() {
  const values = new Map<string, number>();
  return (width: number, screen: string, groups: Record<string, number[][]>) => {
    for (const [name, rows] of Object.entries(groups)) {
      for (const row of rows) {
        row.forEach((value, i) => {
          const key = width + ' ' + name + ' ' + i;
          const expected = values.get(key) ?? value;
          values.set(key, expected);
          expect({ screen, key, value }).toEqual({
            screen,
            key,
            value: expect.closeTo(expected, 0),
          });
        });
      }
    }
  };
}

for (const language of ['en', 'pl'] as const) {
  test.skipIf(!webUrl)(
    'header exits and history in ' + language,
    async () => {
      const browser = await launchBrowser();
      try {
        await withPage(
          browser,
          { viewport: desktop, reducedMotion: 'reduce', firstVisit: true },
          async (page) => {
            page.setDefaultTimeout(10000);
            await initialize(page, language);
            const errors = errorsOf(page);
            const copy = language === 'en' ? en : pl;
            const { game, cases, future, years } = copy;
            const click = (name: string) => page.getByRole('button', { name, exact: true }).click();
            await page.addInitScript(() => {
              Math.random = () => 6.5 / 2147483647;
            });
            const bar = page.getByRole('banner');
            const compare = compareWindow();
            async function switchLanguages(selector: string) {
              const snapshot = () =>
                page.locator(selector).evaluate((node) => ({
                  phase: node.getAttribute('data-phase'),
                  numbers: node.textContent?.match(/\d+/g),
                  state: history.state,
                  slider: node.querySelector('input')?.value,
                  day: node.querySelector('h2')?.textContent?.match(/\d+/g),
                  year: node.matches('.year-name') ? node.textContent : null,
                }));
              const before = await snapshot();
              for (const lang of [language === 'en' ? 'pl' : 'en', language]) {
                await bar.locator('.settings-trigger').click();
                await bar.locator('button[lang=' + lang + ']').click();
                await page.keyboard.press('Escape');
                expect(await bar.locator('.settings-trigger span').textContent()).toBe(
                  lang.toUpperCase(),
                );
                const after = await snapshot();
                expect(after.state).toEqual(before.state);
                expect(after.phase).toBe(before.phase);
                expect(after.year).toBe(before.year);
                expect(after.day).toEqual(before.day);
                expect(after.slider).toBe(before.slider);
              }
              expect((await snapshot()).numbers).toEqual(before.numbers);
            }
            async function layout(screen: string) {
              for (const [width, height] of [
                [1920, 1080],
                [1280, 720],
                [1024, 768],
                [320, 640],
                [390, 844],
                [1440, 900],
              ] as const) {
                await page.setViewportSize({ width, height });

                const metrics = await bar.evaluate(measureHeader);
                checkHeader(metrics, screen, width, height);
                compare(width, screen, metrics.groups);
                expect(await pageWidth(page)).toBeLessThanOrEqual(width);
                if (screen === 'house') {
                  await page.locator('.world-house-back').first().waitFor();
                }
                if (language === 'pl' && [1440, 1024, 390].includes(width)) {
                  await page
                    .locator('.world-canvas[data-covered=false] canvas')
                    .first()
                    .waitFor({ state: 'attached' });
                  await page.evaluate(
                    () =>
                      new Promise<void>((resolve) =>
                        requestAnimationFrame(() => requestAnimationFrame(() => resolve())),
                      ),
                  );
                  await page.screenshot({
                    path: '../../build/bars/' + screen + '-' + width + '.png',
                  });
                }
              }
            }
            await page.goto(webUrl!);
            await page.locator('.welcome').waitFor();
            await layout('welcome');
            await page.evaluate(() => localStorage.setItem('kilovista.welcome', 'shown'));
            await page.goto(webUrl!);
            const start = page.locator('.case-menu');
            const logo = page.getByRole('link', {
              name: language === 'en' ? 'Kilovista, back to start' : 'Kilovista, powrót do startu',
            });
            await start.waitFor();
            const origin = await page.evaluate(() => performance.timeOrigin);
            const length = await page.evaluate(() => history.length);
            const style = await dimensions(page);
            expect(style[1]).toContain('1px solid');
            await layout('start');
            await logo.click();
            expect(await page.evaluate(() => history.length)).toBe(length);
            async function home(selector: string, depth = 1) {
              await logo.click();
              await start.waitFor();
              expect(await page.evaluate(() => performance.timeOrigin)).toBe(origin);
              for (let i = 0; i < depth; i++) {
                await page.goForward();
                if (depth === 2 && i === 0) {
                  await page.locator('.year-card').first().waitFor();
                }
              }
              await page.locator(selector).first().waitFor();
              for (let i = 0; i < depth; i++) {
                await page.goBack();
              }
              await start.waitFor();
              expect(await page.evaluate(() => performance.timeOrigin)).toBe(origin);
            }
            await page.locator('.case-entry').getByText(cases.homeSubtitle).click();
            const slider = page.getByRole('slider');
            await slider.press('ArrowRight');
            const value = await slider.inputValue();
            for (const lang of [language === 'en' ? 'pl' : 'en', language]) {
              await bar.locator('.settings-trigger').click();
              await bar.locator('button[lang=' + lang + ']').click();
              await page.keyboard.press('Escape');
              await bar
                .getByRole('heading', {
                  name: (lang === 'en' ? en : pl).cases.homeSubtitle,
                  level: 1,
                })
                .waitFor();
              expect(await slider.inputValue()).toBe(value);
              expect(await page.locator('.tutorial-panel').getAttribute('data-phase')).toBe('plan');
            }
            expect(await bar.innerText()).toContain(copy.lesson.hud.house);
            expect(await bar.getByRole('button', { name: game.skip }).count()).toBe(0);
            await layout('first');
            expect(await dimensions(page)).toEqual(style);
            const first = await look(page);
            await home('.tutorial-panel');
            await page.locator('.case-entry').getByText(cases.title).click();
            await page.locator('.case-panel[data-phase=plan]').waitFor();
            await layout('case');
            expect(await look(page)).toEqual(first);
            await home('.case-panel');
            for (let i = 2; i < 6; i++) {
              await page.locator('.case-entry').nth(i).click();
              await page.locator('.case-panel[data-phase=plan]').waitFor();
              await layout('case-' + (i + 1));
              await logo.click();
              await start.waitFor();
            }
            await click(game.start);
            await page.locator('.campaign-panel').waitFor();
            await layout('campaign');
            await switchLanguages('.campaign-panel[data-phase=plan]');
            await home('.campaign-panel');
            await page.goForward();
            const next = page.locator('.game-panel[data-phase=result] .game-entry');
            await click(game.play);
            await next.waitFor();
            await layout('result');
            await switchLanguages('.campaign-panel[data-phase=result]');
            await next.click();
            await bar.getByText(game.seasons.WINTER, { exact: false }).waitFor();
            await home('.campaign-panel');
            await page.goForward();
            for (let i = 1; i < 4; i++) {
              await click(game.play);
              await next.click();
            }
            await click(future.title);
            await page.locator('.future[data-phase=plan]').waitFor();
            await layout('finale-plan');
            await click(future.run);
            await page.getByText(years.saved).waitFor();
            await layout('finale-result');
            await page.locator('.future-picker').press('ArrowRight');
            await page.locator('.future-picker').press('Enter');
            await page.getByRole('slider').waitFor();
            await slider.press('ArrowRight');
            await layout('finale');
            await switchLanguages('.future[data-phase=day]');
            await home('.future[data-phase=day]', 4);
            await start.locator('.my-years').first().click();
            await page.locator('.years').waitFor();
            await layout('list');
            await click(years.enter);
            await page.locator('form input').fill('3AKN-7RT9-WMQR-SSTR');
            await click(years.load);
            await page.getByText(years.code).waitFor();
            await page.locator('.year-card button').first().click();
            await page.locator('.year-field').waitFor();
            await layout('years');
            await switchLanguages('.year-name');
            await home('.year-field', 2);
            await page.goForward();
            await page.locator('.year-card').first().waitFor();
            await page.goForward();
            await click(years.watch);
            await page.getByRole('slider').waitFor();
            await logo.click();
            await start.waitFor();
            expect(await page.evaluate(() => performance.timeOrigin)).toBe(origin);
            await page.goForward();
            const checks = page.locator('.year-card input');
            await checks.first().check();
            await checks.nth(1).check();
            await click(years.compare);
            await page.locator('.rival-key').waitFor();
            await layout('comparison');
            await home('.rival-key', 2);
            await start.locator('.explore').click();
            await logo.click();
            await start.waitFor();
            expect(await page.evaluate(() => performance.timeOrigin)).toBe(origin);
            for (const [screen, query] of [
              ['free', 'world=district'],
              ['estate', 'world=estate'],
              ['house', 'world=estate&estate=B&house=12'],
              ['block', 'world=district&level=block'],
            ] as const) {
              await page.goto(new URL('/?' + query, webUrl).href);
              await page.locator('.world-controls').waitFor();
              await layout(screen);
              const loaded = await page.evaluate(() => performance.timeOrigin);
              await logo.click();
              await start.waitFor();
              await page.goBack();
              await page.locator('.world-controls').waitFor();
              await page.goForward();
              await start.waitFor();
              expect(await page.evaluate(() => performance.timeOrigin)).toBe(loaded);
            }
            expect(errors).toEqual([]);
          },
        );
      } finally {
        await browser.close();
      }
    },
    120000,
  );
}

for (const language of ['en', 'pl'] as const) {
  test.skipIf(!webUrl)(
    'free play exits restore Start in ' + language,
    async () => {
      const browser = await launchBrowser();
      try {
        await withPage(
          browser,
          { viewport: desktop, reducedMotion: 'reduce', firstVisit: true },
          async (page) => {
            await initialize(page, language);
            page.setDefaultTimeout(10000);
            const { cases, game, riverside } = language === 'en' ? en : pl;
            const root = new URL('/', webUrl).href;
            const start = page.locator('.case-menu');
            const free = page.getByRole('heading', { name: cases.freePlay.title, exact: true });
            const back = page.locator('.tutorial-link');
            const play = page.getByRole('button', { name: game.start, exact: true });
            async function atStart() {
              await start.waitFor();
              expect(page.url()).toBe(root);
            }
            async function viaBlock() {
              await start.locator('.explore').click();
              await page.locator('[data-site=C]').click();
              await page.locator('.block-band').first().waitFor();
              await page.keyboard.press('Escape');
              await free.waitFor();
              expect(page.url()).toBe(root + '?world=district');
              await back.click();
              await atStart();
            }
            const levers = '&night=55&timers=coordinated&battery=25';
            for (const level of ['estate&estate=B', 'estate&house=12', 'district&level=block']) {
              const url = root + '?world=' + level + levers;
              await page.goto(url);
              const link = page.getByRole('link', { name: cases.freePlay.title, exact: true });
              await link.waitFor();
              await page.reload();
              expect(page.url()).toBe(url);
              const district = root + '?world=district' + levers;
              expect(await link.getAttribute('href')).toBe(district);
              await link.click();
              await free.waitFor();
              expect(page.url()).toBe(district);
              await page.reload();
              await free.waitFor();
              expect(await page.locator('#world-night-share').inputValue()).toBe('55');
              await back.click();
              await atStart();
              await page.reload();
              await atStart();
            }
            await start.locator('.explore').click();
            await free.waitFor();
            expect(page.url()).toBe(root);
            await page.reload();
            await free.waitFor();
            await page.locator('[data-site=B]').click();
            await page.locator('#world-house').waitFor();
            await page.goBack();
            await free.waitFor();
            await page.locator('#world-night-share').fill('75');
            expect(page.url()).toBe(root + '?world=district&night=75');
            await page.reload();
            await free.waitFor();
            await back.click();
            await atStart();
            await page.goBack();
            await free.waitFor();
            expect(await page.locator('#world-night-share').inputValue()).toBe('75');
            await page.goForward();
            await atStart();

            await viaBlock();
            await play.click();
            await page.getByRole('button', { name: game.end, exact: true }).click();
            await atStart();
            await viaBlock();
            await play.click();
            await page.locator('.campaign-panel').waitFor();
            await page.goBack();
            await atStart();
            await viaBlock();
            await start.locator('.case-entry').getByText(cases.title).click();
            await page.getByRole('button', { name: riverside, exact: true }).click();
            await atStart();
            await viaBlock();
            await start.locator('.my-years').click();
            await page.locator('.kv-header .header-exit').click();
            await atStart();
          },
        );
      } finally {
        await browser.close();
      }
    },
    90000,
  );
}

test.skipIf(!webUrl)(
  'the free play row adds one reusable entry and changed levers survive Back',
  async () => {
    const browser = await launchBrowser();
    try {
      await withPage(browser, { viewport: desktop, reducedMotion: 'reduce' }, async (page) => {
        await initialize(page, 'en');
        const root = new URL('/', webUrl).href;
        const row = page.locator('.case-menu .explore');
        const district = page.getByRole('heading', { name: en.cases.freePlay.title, exact: true });
        const exit = page.getByRole('button', { name: 'Back to start', exact: true });
        const logo = page.getByRole('link', { name: 'Kilovista, back to start' });
        const length = () => page.evaluate(() => history.length);
        await page.goto(root);
        await row.waitFor();
        const initial = await length();
        const origin = await page.evaluate(() => performance.timeOrigin);
        await row.click();
        await district.waitFor();
        expect(page.url()).toBe(root);
        expect(await page.evaluate(() => history.state)).toEqual({ freePlay: true });
        expect(await length()).toBe(initial + 1);
        await page.keyboard.press('Escape');
        await district.waitFor();
        await page.goBack();
        await row.waitFor();
        await page.goForward();
        await district.waitFor();
        await exit.click();
        await row.waitFor();

        for (let i = 0; i < 10; i++) {
          await row.click();
          await district.waitFor();
          await (i % 2 ? logo : exit).click();
          await row.waitFor();
          expect(await length()).toBe(initial + 1);
        }
        expect(await page.evaluate(() => performance.timeOrigin)).toBe(origin);
        await page.goForward();
        await district.waitFor();
        await page.reload();
        await district.waitFor();
        await page.goBack();
        await row.waitFor();
        expect(page.url()).toBe(root);

        await row.click();
        const share = page.locator('#world-night-share');
        await share.fill('75');
        const adjusted = root + '?world=district&night=75';
        expect(page.url()).toBe(adjusted);
        expect(await length()).toBe(initial + 1);
        await logo.click();
        await row.waitFor();
        expect(page.url()).toBe(root);
        expect(await length()).toBe(initial + 2);
        await page.goBack();
        await district.waitFor();
        expect(page.url()).toBe(adjusted);
        expect(await share.inputValue()).toBe('75');
        await page.goBack();
        await row.waitFor();
        expect(page.url()).toBe(root);
      });
    } finally {
      await browser.close();
    }
  },
  60000,
);
