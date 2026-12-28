// SPDX-FileCopyrightText: 2026 Kilovista contributors
// SPDX-License-Identifier: Apache-2.0

import {
  chromium,
  firefox,
  type Browser,
  type BrowserContextOptions,
  type Page,
} from 'playwright-core';
/** The running web application, such as the Compose stack's http://127.0.0.1:4183. */
export const webUrl = import.meta.env.VITE_KILOVISTA_WEB_URL;
/** Whether to run tests that play animations. They need a graphics card, which CI lacks. */
export const playback = webUrl && import.meta.env.VITE_KILOVISTA_PLAYBACK !== 'skip';

export function launchBrowser(): Promise<Browser> {
  const name: unknown = import.meta.env.VITE_KILOVISTA_BROWSER ?? 'chrome';
  if (name !== 'chrome' && name !== 'firefox') {
    throw new Error('VITE_KILOVISTA_BROWSER must be chrome or firefox, received ' + String(name));
  }
  const engine = { chrome: chromium, firefox }[name];
  return engine.launch(name === 'chrome' ? { channel: 'chrome' } : {});
}

/**
 * Moves the page's clock on, drawing one frame per 100 ms, the longest step the game takes.
 * `clock.runFor` draws every frame, which takes minutes to catch up without a graphics card.
 */
export async function moveClockOn(page: Page, ms: number) {
  for (let left = ms; left > 0; left -= 100) {
    await page.clock.fastForward(Math.min(100, left));
  }
}

/** Saves a picture to look at. CI keeps none. */
export async function picture(page: Page, name: string) {
  if (playback) {
    await page.screenshot({ path: `../../build/world-game/${name}.png` });
  }
}

/** Presses `play` with the page's clock stopped, so the day cannot end before `skip`. */
export async function playPaused(page: Page, play: string) {
  await page.clock.pauseAt((await page.evaluate(() => Date.now())) + 5000);
  await page.getByRole('button', { name: play, exact: true }).click();
}

/** Presses `skip` and lets the page's clock run again. */
export async function skip(page: Page, name: string) {
  await page.getByRole('button', { name, exact: true }).click();
  await page.clock.resume();
}

/** Runs `use` on a fresh page in its own context, which closes afterwards. */
export async function withPage(
  browser: Browser,
  {
    firstVisit,
    regionalDefaults,
    ...options
  }: BrowserContextOptions & { firstVisit?: boolean; regionalDefaults?: boolean },
  use: (page: Page) => Promise<void>,
) {
  // Playwright Firefox supports touch and narrow viewports but rejects mobile emulation.
  if (options.isMobile && browser.browserType() === firefox) {
    delete options.isMobile;
  }
  const context = await browser.newContext({
    locale: 'en-US',
    timezoneId: 'Europe/Warsaw',
    ...options,
  });
  let page: Page | undefined;
  const failures: string[] = [];
  try {
    if (!regionalDefaults) {
      await context.addInitScript(() => {
        localStorage.setItem('kilovista.currency', 'PLN');
        localStorage.setItem('kilovista.clock', '24');
        localStorage.setItem('kilovista.units', 'metric');
      });
    }
    if (!firstVisit) {
      await context.addInitScript(() => localStorage.setItem('kilovista.welcome', 'shown'));
    }
    page = await context.newPage();
    page.on('pageerror', (error) => record(error.message));
    page.on('requestfailed', (request) => {
      record(`${request.method()} ${request.url()}: ${request.failure()?.errorText}`);
    });
    page.on('response', (response) => {
      if (response.status() >= 400) {
        record(`HTTP ${response.status()} ${response.url()}`);
      }
    });
    await use(page);
  } catch (cause) {
    if (!page) {
      throw cause;
    }
    const copy = await page
      .getByRole('main')
      .innerText({ timeout: 1000 })
      .catch(() => '(main text unavailable)');
    const message = cause instanceof Error ? cause.message : String(cause);
    throw new Error(
      `${message}\nBrowser URL: ${page.url()}\nMain text:\n${copy.slice(0, 4000)}` +
        `\nRecent browser failures:\n${failures.join('\n') || '(none)'}`,
      { cause },
    );
  } finally {
    await context.close();
  }

  function record(failure: string) {
    failures.push(failure);
    if (failures.length > 20) {
      failures.shift();
    }
  }
}

/** Page errors and console errors, each with the address it concerns, if any. */
export function errorsOf(page: Page): string[] {
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  page.on('console', (message) => {
    if (message.type() === 'error') {
      errors.push(`${message.text()} ${message.location().url}`.trim());
    }
  });
  return errors;
}

const technicalTerms: readonly RegExp[] = [
  /\b[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}\b/i,
  /\b[A-Z]{2,}(?:_[A-Z0-9]+)+\b/,
  /\b(?:API|JSON|UTC|ISO|SoC)\b/,
];

/** The technical terms found in some text. */
export function termsIn(copy: string): string[] {
  return technicalTerms.flatMap((term) => copy.match(term) ?? []);
}

/** Visible text of the page's main area; closed details are not part of it. */
export function primaryCopy(page: Page): Promise<string> {
  return page.getByRole('main').innerText();
}

/** How far the page reaches sideways, which must not pass the viewport's width. */
export function pageWidth(page: Page): Promise<number> {
  return page.evaluate(() => document.documentElement.scrollWidth);
}
