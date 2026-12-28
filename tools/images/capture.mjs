// SPDX-FileCopyrightText: 2026 Kilovista contributors
// SPDX-License-Identifier: Apache-2.0

import { createRequire } from 'node:module';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { year } from './year.mjs';
import { preview } from './preview.mjs';

const { chromium } = createRequire(new URL('../../apps/web/package.json', import.meta.url))(
  'playwright-core',
);
const url = process.env.KILOVISTA_WEB_URL ?? 'http://127.0.0.1:24183';
const cases = {
  'case-block': ['C', 11600],
  'case-frost': ['frost', 5500],
  'case-roof': ['B', 2400],
  'case-bakery': ['bakery', 8700],
  'case-nurse': ['nurse', 0],
};
const campaigns = ['season-plan', 'season-play', 'season-result', 'finale', 'rival', 'my-years'];
const names = [
  'start',
  'estate',
  'block',
  ...Object.keys(cases),
  ...campaigns,
  'kilovista',
  'avatar',
];

const requested = process.argv.slice(2);
const selected = new Set(requested.length ? requested : names);
for (const name of selected) {
  if (!names.includes(name)) {
    console.error(`Unknown image ${name}. Choose from ${names.join(', ')}`);
    process.exit(1);
  }
}
if (
  !(await fetch(url, { signal: AbortSignal.timeout(5000) })
    .then((r) => r.ok)
    .catch(() => false))
) {
  console.error(`Game unavailable at ${url}. Run pnpm stack:test`);
  process.exit(1);
}
await mkdir('docs/images', { recursive: true });
const browser = await chromium.launch({ channel: 'chrome', headless: true });
const queue = [...selected].filter((n) => !campaigns.includes(n));
if (campaigns.some((n) => selected.has(n))) {
  queue.unshift('year');
}
try {
  await Promise.all(
    Array.from({ length: 4 }, async () => {
      while (queue.length) {
        const name = queue.shift();
        await (name === 'avatar' ? avatar() : render(name));
      }
    }),
  );
} finally {
  await browser.close();
}

async function openPage(name) {
  const page = await browser.newPage({
    locale: 'en-US',
    timezoneId: 'Europe/Warsaw',
    deviceScaleFactor: 1,
    viewport: name === 'kilovista' ? { width: 1280, height: 640 } : { width: 1440, height: 900 },
    reducedMotion: cases[name]?.[1] ? 'no-preference' : 'reduce',
  });
  page.setDefaultTimeout(12000);
  return page;
}
// The site icon as a full square: GitHub rounds the corners itself.
async function avatar() {
  const icon = await readFile('apps/web/public/favicon.svg', 'utf8');
  const page = await browser.newPage({ viewport: { width: 1024, height: 1024 } });
  await page.setContent(icon.slice(icon.indexOf('<svg')).replace(' rx="14"', ''));
  await page.addStyleTag({ content: 'body { margin: 0; } svg { display: block; }' });
  const bytes = await page.screenshot({ path: 'docs/images/avatar.png' });
  console.log('avatar.png', bytes.length);
  await page.close();
}
async function render(name) {
  const page = await openPage(name);
  const errors = [];
  page.on('pageerror', (error) => errors.push(error));
  try {
    await page.addInitScript(() => {
      localStorage.setItem('kilovista.welcome', 'shown');
      localStorage.setItem('kilovista.language', 'en');
      localStorage.setItem('kilovista.currency', 'EUR');
      localStorage.setItem('kilovista.clock', '24');
      localStorage.setItem('kilovista.units', 'metric');
      Math.random = () => 6.5 / 2147483647;
    });
    const session = await page.context().newCDPSession(page);
    const shot = (key) => capture(page, session, key);
    await page.goto(url);
    await page.locator('.district-projection[data-settled=true]').waitFor();
    if (name === 'year') {
      await year(page, selected, shot);
    } else {
      await scene(page, name);
      await shot(name);
    }
    if (errors.length) {
      throw errors[0];
    }
  } catch (error) {
    console.error(
      name,
      await page
        .locator('body')
        .innerText()
        .catch(() => ''),
    );
    throw error;
  } finally {
    await page.close();
  }
}

async function playCase(page, site, time) {
  await page.locator(`.case-entry[data-place=${site}]:enabled`).click();
  await page.locator('[data-phase=plan]').waitFor();
  await page.locator('.world-canvas[data-covered=false] canvas').first().waitFor();
  if (time) {
    await page.clock.install();
    await page.clock.pauseAt(new Date(await page.evaluate(() => Date.now() + 900)));
  }
  await page.locator('.case-panel .game-entry').press('Enter');
  if (time) {
    await page.locator('.case-progress').waitFor();
    for (let i = 0; i < time; i += 100) {
      await page.clock.fastForward(100);
    }
  } else {
    await page.locator('.outcome-verdict').waitFor();
  }
}

async function scene(page, name) {
  if (name === 'kilovista') {
    await preview(page);
  }
  if (cases[name]) {
    await playCase(page, ...cases[name]);
  }
  if (['estate', 'block'].includes(name)) {
    await freePlay(page, name);
  }
  await page.locator('.world-canvas[data-covered=false] canvas').first().waitFor();
}

async function capture(page, session, key) {
  if (!selected.has(key)) {
    return;
  }
  await page.mouse.move(0, 0);
  const jpg = key === 'kilovista';
  await page.evaluate(() => document.fonts.ready);
  const { data } = await session.send('Page.captureScreenshot', {
    format: jpg ? 'jpeg' : 'webp',
    quality: 85,
  });
  const file = key + (jpg ? '.jpg' : '.webp');
  const bytes = Buffer.from(data, 'base64');
  await writeFile('docs/images/' + file, bytes);
  console.log(file, bytes.length);
}

async function freePlay(page, name) {
  await page.locator('.case-menu .explore').click();
  const site = name === 'block' ? 'C' : 'A';
  await page.locator(`.district-projection[data-settled=true] [data-site=${site}]`).click();
  await page.locator(site === 'C' ? '.block-frame' : '.world-transformer-tag').waitFor();
}
