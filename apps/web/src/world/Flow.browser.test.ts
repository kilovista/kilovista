// SPDX-FileCopyrightText: 2026 Kilovista contributors
// SPDX-License-Identifier: Apache-2.0

// @vitest-environment node
import { expect, test } from 'vitest';
import { launchBrowser, playback, webUrl, withPage } from '../integration/browser';

function observePlayback() {
  // Observe actual uploads to the scene shader, including stepped playback.
  const gl = WebGL2RenderingContext.prototype;
  // oxlint-disable-next-line typescript/unbound-method -- preserve GL receiver
  const location = gl.getUniformLocation;
  // oxlint-disable-next-line typescript/unbound-method -- preserve GL receiver
  const upload = gl.uniform1f;
  const lights = new Set<WebGLUniformLocation>();
  gl.getUniformLocation = function (program, name) {
    const value = location.call(this, program, name);
    if (name === 'sunlight' && value) {
      lights.add(value);
    }
    return value;
  };
  gl.uniform1f = function (slot, value) {
    if (slot && lights.has(slot) && value !== 1 && value !== 1.35) {
      Reflect.set(window, 'sunlight', value);
    }
    upload.call(this, slot, value);
  };
  let renderer = 0;
  Object.assign(window, {
    commits: 0,
    __REACT_DEVTOOLS_GLOBAL_HOOK__: {
      renderers: new Map(),
      supportsFiber: true,
      inject: () => ++renderer,
      onCommitFiberRoot: () => {
        (window as Window & typeof globalThis & { commits: number }).commits++;
      },
      onCommitFiberUnmount: () => {},
    },
  });
}

async function samplePlayback(selector: string) {
  const el = document.querySelector(selector)!;

  const commits = () => Reflect.get(window, 'commits') as number;
  const before = commits();
  const x: number[] = [],
    light: number[] = [];
  const start = performance.now();
  while (performance.now() - start < 2000) {
    await new Promise(requestAnimationFrame);
    x.push(el.getBoundingClientRect().left);
    light.push(Number(Reflect.get(window, 'sunlight')));
  }
  const deltas = x
    .slice(1)
    .map((v, i) => v - x[i]!)
    .sort((a, b) => a - b);
  return {
    positions: new Set(x).size,
    lights: new Set(light).size,
    commits: commits() - before,
    min: deltas[0]!,
    median: deltas[Math.floor(deltas.length / 2)]!,
    max: deltas.at(-1)!,
  };
}
for (const scenario of ['start', 'case']) {
  test.runIf(playback)(
    'continuous and reduced playback in ' + scenario,
    async () => {
      const browser = await launchBrowser();
      try {
        for (const reduced of [false, true]) {
          await withPage(
            browser,
            {
              viewport: { width: 1024, height: 768 },
              reducedMotion: reduced ? 'reduce' : 'no-preference',
            },
            async (page) => {
              await page.addInitScript(observePlayback);
              const free = scenario === 'start';
              await page.goto(
                new URL(free ? '/?world=district' : '/?case=eight-cars', webUrl).href,
              );
              await page.locator('.world-canvas[data-covered=false] canvas').waitFor();
              // Compare distances over equal frame intervals, independent of host scheduling.
              await page.clock.install();
              await page.clock.pauseAt(new Date(await page.evaluate(() => Date.now() + 1000)));
              await page.locator(free ? '.world-play' : '.case-panel .game-entry').click();
              if (!free) {
                await page.clock.runFor(3900);
              }
              const sample = page.evaluate(
                samplePlayback,
                free ? '.world-time-track .kv-thumb' : '.case-progress span',
              );
              await page.clock.runFor(2016);
              const result = await sample;
              expect(result.commits).toBeGreaterThan(0);
              expect(result.commits).toBeLessThan(30);
              expect(result.min).toBeGreaterThanOrEqual(0);
              const limits = reduced
                ? { min: 5, max: 10, lights: 2, step: 6 }
                : { min: 40, max: Infinity, lights: 40, step: 3 * result.median };
              expect(result.positions).toBeGreaterThanOrEqual(limits.min);
              expect(result.positions).toBeLessThanOrEqual(limits.max);
              expect(result.lights).toBeGreaterThanOrEqual(limits.lights);
              expect(result.lights).toBeLessThanOrEqual(limits.max);
              expect(result.max).toBeLessThanOrEqual(limits.step);
            },
          );
        }
      } finally {
        await browser.close();
      }
    },
    30000,
  );
}

test.runIf(webUrl)(
  'house time survives pause, translation and house changes',
  async () => {
    const browser = await launchBrowser();
    try {
      await withPage(
        browser,
        { viewport: { width: 1024, height: 768 }, reducedMotion: 'no-preference' },
        async (page) => {
          await page.addInitScript(() => localStorage.setItem('kilovista.language', 'en'));
          await page.goto(new URL('/?world=estate', webUrl).href);
          const picker = page.locator('#world-house');
          await picker.selectOption('2');
          const play = page.locator('.world-play');
          const heading = page.locator('.world-house-time');
          const read = async (prefix: string) => {
            const [title, time] = await heading.evaluate((el) => [
              el.textContent,
              document.querySelector('.world-time')!.textContent,
            ]);
            expect(title).toBe(prefix + ' ' + time);
            return time;
          };
          await heading.locator('time').waitFor();
          const initial = await read('At');
          await play.click();
          await page.waitForTimeout(430);
          expect(await read('At')).not.toBe(initial);
          await play.click();
          await page.waitForTimeout(200);
          const paused = await read('At');
          await page.locator('.settings-trigger').click();
          await page.locator('.settings-list [lang=pl]').click();
          await page.keyboard.press('Escape');
          await heading.filter({ hasText: /^O / }).waitFor();
          expect(await read('O')).toBe(paused);
          await picker.selectOption('3');
          expect(await read('O')).toBe(paused);
          const track = page.locator('.world-time-track .kv-slider');
          const ring = () => track.evaluate((el) => getComputedStyle(el).outlineStyle);
          await track.locator('input').click();
          expect(await ring()).toBe('none');
          await page.keyboard.press('Shift+Tab');
          await page.keyboard.press('Tab');
          expect(await ring()).toBe('solid');
        },
      );
    } finally {
      await browser.close();
    }
  },
  20000,
);
