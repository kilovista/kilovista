// SPDX-FileCopyrightText: 2026 Kilovista contributors
// SPDX-License-Identifier: Apache-2.0

// @vitest-environment node
import { rowBounds } from './car-bounds.test-support';
import axe from 'axe-core';
import type { Browser, Page } from 'playwright-core';
import { afterAll, beforeAll, describe, expect, test } from 'vitest';
import { errorsOf, launchBrowser, playback, webUrl, withPage } from '../../integration/browser';
import { initialize } from '../../integration/consistency-support';
import roof from '../../i18n/locales/en/roof.json';
import en from '../../i18n/locales/en/world.json';
import pl from '../../i18n/locales/pl/world.json';

async function accessibility(page: Page) {
  await page.addScriptTag({ content: axe.source });
  const violations = await page.evaluate(async () => {
    const result = await (window as Window & typeof globalThis & { axe: typeof axe }).axe.run();
    return result.violations.map((v) => [v.id, v.nodes.map((n) => n.target)]);
  });
  expect(violations).toEqual([]);
}

async function checkBill(page: Page) {
  const row = page.locator('.outcome-row').last();
  const bounds = await row.evaluate((element) => {
    const label = element.querySelector('b')!;
    const amount = element.querySelector('b + span')!;
    const singleLine = (node: Element) =>
      node.getBoundingClientRect().height <= parseFloat(getComputedStyle(node).lineHeight) + 1;
    return {
      oneLine: singleLine(label) && singleLine(amount),
      gap: amount.getBoundingClientRect().left - label.getBoundingClientRect().right,
      fits: amount.getBoundingClientRect().right <= element.getBoundingClientRect().right,
    };
  });
  expect(bounds.oneLine).toBe(true);
  expect(bounds.gap).toBeGreaterThanOrEqual(6);
  expect(bounds.fits).toBe(true);
}

async function clearTags(page: Page) {
  const result = await page.evaluate((rows) => {
    const tags = [...document.querySelectorAll('.bay-tag')].map((el) => el.getBoundingClientRect());
    const panel = document.querySelector('.case-panel')!.getBoundingClientRect();
    const frame = document.querySelector('.case-frame')!.getBoundingClientRect();
    const overlaps = tags.some((a, i) =>
      [panel, ...tags.slice(i + 1)].some(
        (b) => a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top,
      ),
    );
    const cars = tags.some((a) =>
      rows.some(
        ({ bottom, top }) =>
          a.top < frame.top + (bottom * frame.height) / 100 &&
          a.bottom > frame.top + (top * frame.height) / 100,
      ),
    );
    return {
      count: tags.length,
      overlaps,
      cars,
      overflow: document.documentElement.scrollWidth > innerWidth,
    };
  }, rowBounds);
  expect(result).toEqual({ count: 8, overlaps: false, cars: false, overflow: false });
}

describe.runIf(webUrl)('Resident cases', () => {
  let browser: Browser;
  beforeAll(async () => {
    browser = await launchBrowser();
  });
  afterAll(async () => {
    await browser?.close();
  });
  for (const [width, height, language] of [
    [1440, 900, 'en'],
    [1440, 900, 'pl'],
    [1280, 800, 'en'],
    [1024, 768, 'en'],
    [1024, 768, 'pl'],
    [390, 844, 'en'],
    [390, 844, 'pl'],
  ] as const) {
    test.runIf(playback)(
      language + ' at ' + width,
      async () => {
        await withPage(
          browser,
          {
            viewport: { width, height },
            reducedMotion: width === 1440 ? 'no-preference' : 'reduce',
          },
          async (page) => {
            await initialize(page, language);
            const copy = language === 'en' ? en : pl;
            const errors = errorsOf(page);
            const root = new URL('/', webUrl).href;
            const capture = async (stage: string) => {
              await page.screenshot({
                path: '../../build/world-case/' + stage + '-' + width + '-' + language + '.png',
              });
            };
            const press = (key: string) => page.keyboard.press(key);
            const enter = () => press('Enter');
            await page.goto(root);
            const pin = page.locator('.case-pin[data-place=C]:enabled');
            await pin.waitFor();
            await capture('start');
            const length = await page.evaluate(() => history.length);
            await pin.press('Enter');
            const slider = page.getByRole('slider');
            await slider.waitFor();
            expect(page.url()).toBe(root + '?case=eight-cars');
            expect(await page.evaluate(() => history.length)).toBe(length + 1);
            await page.goBack();
            await page.locator('.case-entry[data-place=C]:enabled').press('Enter');
            await slider.press('ArrowLeft');
            await page.reload();
            await page.locator('.case-view .world-canvas[data-covered=false] canvas').waitFor();
            expect(await slider.getAttribute('aria-valuetext')).toBe('22:00');
            await clearTags(page);
            await capture('plan');
            await accessibility(page);
            await page.clock.install();
            await page.clock.pauseAt(new Date(await page.evaluate(() => Date.now() + 1000)));
            const action = page.locator('.case-panel .game-entry');
            await action.press('Enter');
            await page.clock.runFor(10000);
            expect(await page.locator('.case-panel h2').innerText()).toContain('23:00');
            await clearTags(page);
            await capture('night');
            await page.clock.runFor(10200);
            await page.clock.runFor(80);
            expect(await page.locator('.outcome-cause').innerText()).toContain(
              language === 'en' ? '15.5' : '15,5',
            );
            const hint = await page.locator('.outcome-hint').innerText();
            expect(hint).toContain(language === 'en' ? 'spare time' : 'zapas czasu');
            await capture('lost');
            await checkBill(page);
            await action.press('Enter');
            expect(await page.locator('.outcome-hint').innerText()).toBe(hint);
            expect(await slider.getAttribute('aria-valuetext')).toBe('22:00');
            await press('Tab');
            await press('ArrowDown');
            expect(
              await page.getByRole('radio', { name: copy.cases.LEAST_SLACK }).isChecked(),
            ).toBe(true);
            await slider.press('ArrowLeft');
            await action.press('Enter');
            await page.clock.runFor(100);
            await press('Tab');
            await enter();
            await page.clock.runFor(100);
            expect(await action.innerText()).toContain(copy.cases.frost.title);
            expect(await page.locator('.outcome-row[data-state=ok]').count()).toBe(3);
            expect(
              await page.locator('.outcome-verdict h2').evaluate((e) => getComputedStyle(e).color),
            ).toBe(
              await page
                .locator('.outcome-row svg')
                .first()
                .evaluate((e) => getComputedStyle(e).color),
            );
            await capture('won');
            await checkBill(page);
            await page.clock.resume();
            await accessibility(page);
            await page.locator('.outcome-ways > div button:last-child').press('Enter');
            await pin.waitFor();
            await page.reload();
            const score = page.locator('.case-entry[data-place=C] .case-score');
            expect(await score.innerText()).toContain('★★★');
            expect(errors).toEqual([]);
          },
        );
      },
      60000,
    );
  }
  test.runIf(playback)(
    'skips each unfinished case once before wrapping',
    async () => {
      await withPage(browser, { reducedMotion: 'reduce' }, async (page) => {
        await initialize(page, 'en');
        await page.goto(new URL('/?case=eight-cars', webUrl).href);
        const primary = page.locator('.case-panel .game-entry');
        for (const id of [
          'eight-cars',
          'before-the-frost',
          'east-west-roof',
          'dearest-quarter-hour',
          'nurse-on-call',
        ]) {
          await page.locator('[data-phase=plan]').waitFor();
          expect(new URL(page.url()).searchParams.get('case')).toBe(id);
          await primary.press('Enter');
          if (id !== 'nurse-on-call') {
            await page.locator('.case-progress').waitFor();
            await primary.press('Enter');
          }
          await page.getByRole('button', { name: 'Skip this case' }).press('Enter');
        }
        await page.locator('[data-case=C][data-phase=plan]').waitFor();
      });
    },
    45000,
  );
  test.runIf(playback)(
    'the default result and retry restore 20.0 °C after natural playback',
    async () => {
      await withPage(browser, { viewport: { width: 1440, height: 900 } }, async (page) => {
        await initialize(page, 'en');
        await page.goto(new URL('/?case=before-the-frost', webUrl).href);
        await page.locator('.case-view .world-canvas[data-covered=false] canvas').waitFor();
        await page.clock.install();
        await page.clock.pauseAt(new Date(await page.evaluate(() => Date.now() + 1000)));
        const primary = page.locator('.case-panel .game-entry');
        await primary.press('Enter');
        await page.clock.runFor(20200);
        expect(await page.locator('.case-sun').innerText()).toContain('18:30');
        expect(await page.locator('.air').innerText()).toContain('20.0 °C');
        await primary.press('Enter');
        await page.locator('.case-rules').first().waitFor();
        expect(await page.locator('.air').innerText()).toContain('20.0 °C');
      });
    },
    90000,
  );
  for (const exit of ['Escape', 'End game']) {
    test(
      'direct frost link continues to the year after the other cases and exits with ' + exit,
      async () => {
        await withPage(browser, { firstVisit: true }, async (page) => {
          await initialize(page, 'en');
          const root = new URL('/', webUrl).href;
          await page.addInitScript(() => {
            for (const id of [
              'eight-cars',
              'east-west-roof',
              'dearest-quarter-hour',
              'nurse-on-call',
            ]) {
              localStorage.setItem('kilovista.cases.' + id, '3');
            }
          });
          await page.goto(root + '?case=before-the-frost');
          await page.getByRole('radio').nth(2).press('Space');
          await page.getByRole('radio').nth(7).press('Space');
          const primary = page.locator('.case-panel .game-entry');
          await primary.press('Enter');
          await page.locator('.case-progress').waitFor();
          await primary.press('Enter');
          await page.getByRole('button', { name: en.game.start, exact: true }).press('Enter');
          await page.locator('.game-panel[data-phase=plan]').waitFor();
          if (exit === 'Escape') {
            await page.keyboard.press(exit);
          } else {
            await page.getByRole('button', { name: en.game.end, exact: true }).click();
          }
          await page.locator('.case-pin:enabled').first().waitFor();
          expect(page.url()).toBe(root);
        });
      },
      45000,
    );
  }
  test.runIf(playback)(
    'plays the full frost day and replaces it with the unfinished roof case',
    async () => {
      await withPage(browser, { viewport: { width: 1440, height: 900 } }, async (page) => {
        await initialize(page, 'en');
        const errors = errorsOf(page);
        await page.goto(webUrl!);
        const pin = page.locator('.case-pin[data-place=frost]:enabled');
        await pin.waitFor({ state: 'visible' });
        await pin.focus();
        await page.locator('.world-canvas[data-covered=false] canvas').waitFor();
        await page.locator('.district-projection[data-settled=true]').waitFor();
        expect(await pin.evaluate((el) => document.activeElement === el)).toBe(true);
        await pin.press('Enter');
        const length = await page.evaluate(() => history.length);
        await page.locator('.world-canvas[data-covered=false] canvas').waitFor();
        await page.getByRole('radio').nth(2).press('Space');
        await page.getByRole('radio').nth(7).press('Space');
        const widths = () =>
          page
            .locator('.frost-tag:is(.air,.walls)')
            .evaluateAll((tags) => tags.map((tag) => tag.getBoundingClientRect().width));
        const plan = await widths();
        expect(plan).toHaveLength(2);
        await page.clock.install();
        await page.clock.pauseAt(new Date(await page.evaluate(() => Date.now() + 1000)));
        const primary = page.locator('.case-panel .game-entry');
        await primary.press('Enter');
        await page.clock.runFor(5000);
        expect(await page.locator('[data-minute]').innerText()).toBe('18:00');
        expect(await widths()).toEqual(plan);
        expect(await page.locator('.frost-tag.front').innerText()).toContain('17:00');
        await page.clock.runFor(15200);
        expect(await page.locator('.case-sun').innerText()).toContain('12:00');
        expect(await primary.innerText()).toContain(roof.title);
        await page.clock.resume();
        await primary.press('Enter');
        await page.locator('.roof-view').waitFor();
        expect(await page.evaluate(() => history.length)).toBe(length);
        await page.goBack();
        await pin.waitFor();
        expect(errors).toEqual([]);
      });
    },
    90000,
  );
  for (const [width, height] of [
    [1440, 900],
    [1280, 720],
    [768, 1024],
    [2560, 1300],
    [1024, 768],
    [390, 844],
  ] as const) {
    test.runIf(playback)(
      'fits six Start entries and every suggested pin at ' + width,
      async () => {
        await withPage(browser, { viewport: { width, height } }, async (page) => {
          await initialize(page, 'pl');
          const errors = errorsOf(page);
          await page.goto(webUrl!);
          await page.locator('.case-pin').first().waitFor();
          expect(await page.locator('.case-entry').count()).toBe(6);
          const issues = await page.evaluate(() => {
            const issues: string[] = [];
            const menu = document.querySelector<HTMLElement>('.case-menu')!;
            const explore = menu.querySelector('button.explore')!;
            const pins = document.querySelector<HTMLElement>('.case-pins')!;
            function checkTargets(boxes: DOMRect[], i: number) {
              const pane = pins.parentElement!.getBoundingClientRect();
              const size = Math.min(pane.width / 1036, pane.height / 890);
              // Roof centres in the district model's 1036 by 890 projection.
              for (const [j, x, y] of [
                [0, 798, 472],
                [1, 145, 285],
                [2, 487, 676],
                [3, 798, 205],
                [4, 137, 582],
                [5, 787, 668],
              ] as const) {
                const box = boxes[j]!;
                const tip =
                  j === i
                    ? j === 0 || j === 3 || j === 5
                      ? box.right - 25
                      : box.left + 25
                    : box.left + box.width / 2;
                if (
                  Math.abs(tip - pane.left - pane.width / 2 - (x - 518) * size) > 2 ||
                  Math.abs(box.bottom + 10 - pane.top - pane.height / 2 - (y - 445) * size) > 2
                ) {
                  issues.push('target ' + j);
                }
              }
            }
            const titles = [
              'Jedno auto, jedna noc',
              'Osiem aut, moc na cztery',
              'Przed mrozem',
              'Dach wschód–zachód',
              'The dearest quarter hour',
              'Dyżur pielęgniarki',
            ];
            const next = pins.querySelector('[data-next=true]')!;
            const other = pins.querySelector('[data-next=false]')!;
            const row = menu.querySelector('.case-entry[data-next=true]')!;
            const regular = menu.querySelector('.case-entry[data-next=false]')!;
            for (let i = 0; i < 6; i++) {
              menu.querySelectorAll('.case-entry').forEach((e) => e.remove());
              pins.replaceChildren();
              const boxes = titles.map((title, j) => {
                const pin = (j === i ? next : other).cloneNode(true) as HTMLElement;
                const button = (j === i ? row : regular).cloneNode(true) as HTMLElement;
                const tag = pin.querySelector('b');
                if (tag) {
                  tag.textContent = title;
                }
                button.querySelector('b')!.textContent = title;
                const rating = button.querySelector('span')!;
                rating.className = 'case-score';
                rating.textContent = '★★☆';
                pins.append(pin);
                menu.insertBefore(button, explore);
                return pin.getBoundingClientRect();
              });
              const bounds = pins.getBoundingClientRect();
              checkTargets(boxes, i);
              const name = menu.querySelector('.case-entry[data-next=true] b')!;
              if (
                name.nextElementSibling!.getBoundingClientRect().left -
                  name.getBoundingClientRect().right <
                8
              ) {
                issues.push('gap ' + i);
              }
              const rows = [...menu.querySelectorAll<HTMLElement>('.case-entry')];
              if (
                rows.some(
                  (r) =>
                    r.scrollWidth > r.clientWidth ||
                    r.offsetHeight !== rows[0]!.offsetHeight ||
                    r.offsetHeight < 44,
                )
              ) {
                issues.push('row ' + i);
              }
              if (
                boxes.some(
                  (a, n) =>
                    a.left < bounds.left ||
                    a.top < bounds.top ||
                    a.right > bounds.right ||
                    a.bottom > bounds.bottom ||
                    a.width < 44 ||
                    a.height < 44 ||
                    boxes
                      .slice(n + 1)
                      .some(
                        (b) =>
                          a.left < b.right &&
                          a.right > b.left &&
                          a.top < b.bottom + 11 &&
                          a.bottom + 11 > b.top,
                      ),
                )
              ) {
                issues.push(
                  'pin ' + i + JSON.stringify(boxes.map((r) => [r.x, r.y, r.width, r.height])),
                );
              }
              if (innerWidth >= 900 && explore.getBoundingClientRect().bottom > innerHeight + 1) {
                issues.push('explore ' + i);
              }
            }
            return issues;
          });
          expect(issues).toEqual([]);
          await page.locator('.explore').press('Enter');
          await page.locator('.world-play').waitFor();
          expect(errors).toEqual([]);
        });
      },
      30000,
    );
  }
  for (const [width, height, language] of [
    [1440, 900, 'en'],
    [1024, 768, 'pl'],
    [390, 844, 'en'],
    [390, 844, 'pl'],
  ] as const) {
    test.runIf(playback)(
      'frost by keyboard at ' + width + ' ' + language,
      async () => {
        await withPage(
          browser,
          {
            viewport: { width, height },
            reducedMotion: width === 1440 ? 'no-preference' : 'reduce',
          },
          async (page) => {
            await initialize(page, language);
            await page.addInitScript(() => {
              for (const id of [
                'house',
                'east-west-roof',
                'dearest-quarter-hour',
                'nurse-on-call',
              ]) {
                localStorage.setItem('kilovista.cases.' + id, '3');
              }
            });
            const errors = errorsOf(page);
            const root = new URL('/', webUrl).href;
            const copy = language === 'en' ? en : pl;
            const other = language === 'en' ? pl : en;
            await page.goto(root);
            const start = page.locator('.case-entry[data-place=frost]:enabled');
            await start.waitFor({ state: 'visible' });
            await start.focus();
            await page.locator('.world-canvas[data-covered=false] canvas').waitFor();
            await page.locator('.district-projection[data-settled=true]').waitFor();
            expect(await start.evaluate((el) => document.activeElement === el)).toBe(true);
            await start.press('Enter');
            const length = await page.evaluate(() => history.length);
            const radio = page.getByRole('radio');
            const action = page.locator('.case-panel .game-entry');
            const key = (name: string) => page.keyboard.press(name);
            const run = () => action.press('Enter');
            const title = page.locator('.case-panel h2').first();
            await title.waitFor();
            expect(await title.innerText()).toBe(copy.cases.frost.degrees);
            expect(await title.evaluate((e) => document.activeElement === e)).toBe(true);
            await key('Tab');
            await key('ArrowRight');
            await page.reload();
            await page.locator('.world-canvas[data-covered=false] canvas').waitFor();
            expect(await radio.first().isChecked()).toBe(true);
            expect(await radio.nth(4).isChecked()).toBe(true);
            const fits = await page.locator('.case-rules').evaluateAll((groups) =>
              groups.every((group) => {
                for (const label of group.querySelectorAll('label')) {
                  const a = label.getBoundingClientRect(),
                    b = label.querySelector('span')!.getBoundingClientRect();
                  if (b.left - a.left < 6 || a.right - b.right < 6) {
                    return false;
                  }
                }
                const tiles = [...group.querySelectorAll('label')].map((e) =>
                  e.getBoundingClientRect(),
                );
                return tiles.every(
                  (r) =>
                    r.height >= 44 && r.width >= 44 && r.y === tiles[0]!.y && r.right <= innerWidth,
                );
              }),
            );
            expect(fits).toBe(true);
            expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width);
            await accessibility(page);
            await run();
            await page.locator('.settings-trigger').press('Enter');
            await page.locator('.settings-list button[lang][aria-pressed=false]').press('Enter');
            await page.keyboard.press('Escape');
            await page.getByText(other.cases.frost.load).waitFor();
            await run();
            expect(await page.locator('.outcome-row[data-state=no]').innerText()).toContain(
              other.cases.frost.goals.street,
            );
            expect(await page.locator('.outcome-cause').innerText()).toContain('18:30');
            expect(await page.locator('.outcome-row[data-state=no]').innerText()).toContain(
              language === 'en' ? '2,46' : '2.46',
            );
            await accessibility(page);
            await run();
            await key('Tab');
            await key('ArrowRight');
            await key('ArrowRight');
            await key('Tab');
            for (let i = 0; i < 3; i++) {
              await key('ArrowRight');
            }
            expect(await radio.nth(2).isChecked()).toBe(true);
            expect(await radio.nth(7).isChecked()).toBe(true);
            await key('Tab');
            await key('Enter');
            await page.locator('.case-progress').waitFor();
            await key('Tab');
            await key('Enter');
            await page.getByText(other.cases.frost.why).waitFor();
            expect(await action.innerText()).toContain(other.cases.title);
            await accessibility(page);
            await run();
            await page.getByRole('slider').waitFor();
            expect(page.url()).toBe(root + '?case=eight-cars');
            expect(await page.evaluate(() => history.length)).toBe(length);
            await page.goBack();
            await start.waitFor();
            expect(await start.innerText()).toContain('★★★');
            await page.goForward();
            await page.getByRole('slider').waitFor();
            await key('Escape');
            await start.waitFor();
            await start.press('Enter');
            await page
              .getByRole('button', { name: other.cases.frost.run, exact: true })
              .press('Enter');
            await page.locator('.case-progress').waitFor();
            await page.goBack();
            await start.waitFor();
            await page.goForward();
            await page.getByText(other.cases.frost.run).waitFor();
            await key('Escape');
            await start.waitFor();
            expect(errors).toEqual([]);
          },
        );
      },
      45000,
    );
  }
  for (const language of ['en', 'pl'] as const) {
    test(
      'solar street plan tags stay separate in ' + language,
      async () => {
        const viewport = { width: 1280, height: 720 };
        await withPage(browser, { viewport, reducedMotion: 'reduce' }, async (page) => {
          await initialize(page, language);
          await page.goto(new URL('/?case=east-west-roof', webUrl).href);
          await page.locator('.roof-view .world-canvas[data-covered=false] canvas').waitFor();
          const radios = page.getByRole('radio');
          await radios.nth(3).press('Space');
          await radios.nth(7).press('Space');
          await page.evaluate(() => document.fonts.ready.then(() => true));
          for (const width of [1280, 1366]) {
            await page.setViewportSize({ width, height: width === 1280 ? 720 : 768 });
            const tags = page.locator('.roof-view :is(.case-trouble, .case-sun, .roof-plan)');
            const boxes = await tags.evaluateAll((nodes) =>
              nodes.map((n) => n.getBoundingClientRect().toJSON()),
            );
            expect(boxes).toHaveLength(3);
            for (const [i, a] of boxes.entries()) {
              expect(a.width).toBeGreaterThan(0);
              for (const b of boxes.slice(i + 1)) {
                expect(
                  a.right <= b.left || b.right <= a.left || a.bottom <= b.top || b.bottom <= a.top,
                ).toBe(true);
              }
            }
            await page.screenshot({
              path: '../../build/world-roof/plan-' + width + '-' + language + '.png',
            });
          }
        });
      },
      30000,
    );
  }
  for (const [width, height, language] of [
    [1440, 900, 'en'],
    [1024, 768, 'pl'],
    [390, 844, 'pl'],
  ] as const) {
    test.runIf(playback)(
      'solar street by keyboard at ' + width,
      async () => {
        await withPage(
          browser,
          {
            viewport: { width, height },
            reducedMotion: width === 1440 ? 'no-preference' : 'reduce',
          },
          async (page) => {
            await initialize(page, language);
            const errors = errorsOf(page);
            const root = new URL('/', webUrl).href;
            const capture = async (name: string) => {
              expect(await page.locator('main').innerText()).not.toContain('NaN');
              expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width);
              await page.screenshot({
                path: '../../build/world-roof/' + name + '.png',
              });
            };
            await page.goto(root);
            const pin = page.locator('.case-pin[data-place=B]:enabled');
            await pin.waitFor();
            await page.locator('.district-projection[data-settled=true]').waitFor();
            if (width !== 1024) {
              await capture('start-' + width);
            }
            await pin.press('Enter');
            const ready = page.locator('.roof-view .world-canvas[data-covered=false] canvas');
            await ready.waitFor();
            expect(page.url()).toBe(root + '?case=east-west-roof');
            const radios = page.getByRole('radio');
            const key = (name: string) => page.keyboard.press(name);
            const action = page.locator('.case-panel .game-entry');
            const run = () => action.press('Enter');
            const title = page.locator('.case-panel h2').first();
            expect(await title.evaluate((e) => document.activeElement === e)).toBe(true);
            await key('Tab');
            await key('ArrowDown');
            expect(await radios.nth(2).isChecked()).toBe(true);
            await page.reload();
            await ready.waitFor();
            await page.waitForTimeout(300);
            expect(await radios.nth(1).isChecked()).toBe(true);
            expect(await radios.nth(6).isChecked()).toBe(true);
            await capture('plan-south-14-' + width);
            await accessibility(page);
            const flow = page.locator('.roof-flow');
            const initial = (await flow.boundingBox())!.width;
            expect(await flow.innerText()).toContain(
              language === 'en' ? '26.0 kW out' : '26,0 kW do sieci',
            );
            if (width === 1440) {
              await replayRoof(page, run, capture, initial);
            } else {
              await run();
              await page.locator('.case-progress').waitFor();
              await run();
            }
            await page.locator('.outcome-verdict').waitFor();
            expect(await page.locator('.outcome-cause').innerText()).toContain('20:00');
            expect(await page.locator('.outcome-row[data-state=no]').innerText()).toContain(
              '41% / 50%',
            );
            expect(await flow.innerText()).toContain(language === 'en' ? 'kW in' : 'kW z sieci');
            if (width === 1440) {
              await capture('lost-default');
            }
            await retryRoof(page, language, run, capture, width === 1440);
            await run();
            await page.locator('.bakery-view').waitFor();
            await page.goBack();
            await pin.waitFor();
            expect(await page.locator('.case-entry[data-place=B]').innerText()).toContain('★★★');
            expect(errors).toEqual([]);
          },
        );
      },
      120000,
    );
  }
});

async function replayRoof(
  page: Page,
  run: () => Promise<void>,
  capture: (name: string) => Promise<void>,
  initial: number,
) {
  const flow = page.locator('.roof-flow');
  // Align animation frames with the start of playback. One game minute lasts 13.89 ms.
  const start = new Date('2026-06-01T10:00:00Z');
  await page.clock.install({ time: start });
  await page.clock.pauseAt(new Date(start.getTime() + 1008));
  await run();
  await page.locator('.case-progress').waitFor();
  let elapsed = 0;
  for (const [ms, time] of [
    [1472, '13:45'],
    [5424, '18:30'],
    [6256, '19:30'],
    [9168, '23:00'],
  ] as const) {
    await page.clock.runFor(ms - elapsed);
    elapsed = ms;
    expect(await page.locator('[data-minute]').innerText()).toBe(time);
    expect((await flow.boundingBox())!.width).toBe(initial);
    await capture('replay-' + time.replace(':', ''));
  }
  expect(await flow.innerText()).toContain('kW in');
  await page.clock.runFor(20200 - elapsed);
  await page.clock.resume();
}

async function retryRoof(
  page: Page,
  language: string,
  run: () => Promise<void>,
  capture: (name: string) => Promise<void>,
  desktop: boolean,
) {
  const radios = page.getByRole('radio');
  const key = (name: string) => page.keyboard.press(name);
  const flow = page.locator('.roof-flow');
  await run();
  await radios.nth(8).press('Space');
  await run();
  await page.locator('.case-progress').waitFor();
  await run();
  await page.locator('.outcome-verdict').waitFor();
  expect(await page.locator('.outcome-cause').innerText()).toContain('13:00');
  expect(await flow.innerText()).toBe(language === 'en' ? '46.2 / 30 kW' : '46,2 / 30 kW');
  await accessibility(page);
  if (desktop) {
    await capture('lost-south-22');
  }
  await run();
  await radios.nth(3).press('Space');
  await radios.nth(7).press('Space');
  if (desktop) {
    await page.waitForTimeout(650);
    await capture('plan-east-west-18');
  }
  await radios.nth(2).press('Space');
  await radios.nth(6).press('Space');
  await key('Tab');
  await key('Enter');
  await page.locator('.case-progress').waitFor();
  await key('Tab');
  await key('Enter');
  await page.locator('.outcome-verdict').waitFor();
  expect(await page.locator('.outcome-row[data-state=ok]').count()).toBe(3);
  await accessibility(page);
  if (desktop) {
    await capture('won-west-14');
  }
}
