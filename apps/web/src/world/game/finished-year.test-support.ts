// SPDX-FileCopyrightText: 2026 Kilovista contributors
// SPDX-License-Identifier: Apache-2.0

import type { Item } from '../world-campaign';

import { rules, answer } from './campaign.test-support';
import { advance, begin, initial } from './world-game';
import { startTrial } from './finale-state';
import type { Page } from 'playwright-core';
import english from '../../i18n/locales/en/world.json';
import { webUrl } from '../../integration/browser';

export const game = begin(rules, answer(initial(rules)));

// FinaleStudy encodes equipment * 4 + full + 2 * spread.
const paths = [
  [1025, 1541, 1671, 1734],
  [267, 296, 296, 314],
  [272, 279, 276, 404],
];
const items: Item[] = ['CA', 'CB', 'BA', 'BB', 'BS', 'TA', 'TB', 'IA', 'IB'];

export function finishedYear(number: number) {
  const campaign = {
    ...game.rules,
    prices: { CA: 30, CB: 30, BA: 30, BB: 30, BS: 30, TA: 50, TB: 50, IA: 50, IB: 50 },
    spreadFee: 2,
    seasons: rules.seasons.map((row, i) => ({ ...row, income: i === 0 ? 88 : 47 })),
  };
  let current = begin(campaign, game.plan);
  const path = number === 0 ? [0, 0, 0, 0] : paths[number - 1]!;
  for (const code of path) {
    const owned = items.filter((_, i) => Boolean(code & (4 << i)));
    const spread = Boolean(code & 2);
    const selection = {
      season: current.season,
      owned,
      full: Boolean(code & 1),
      spread,
      fee: spread ? 2 : 0,
    };
    current = advance(
      { ...current, selection, plan: { ...answer(selection), ...selection }, phase: 'result' },
      'next',
    );
  }
  return current;
}

export async function restoreYear(
  page: Page,
  number: number,
  title: string = english.future.title,
) {
  const year = finishedYear(number);
  // Restore once. A subsequent reload belongs to the actual challenge.
  await page.addInitScript(
    ({ game, trial }) => {
      if (history.state?.resume || location.pathname !== '/') {
        return;
      }
      const entry = { riverside: crypto.randomUUID(), screen: 'game' };
      history.pushState(entry, '');
      history.pushState(
        { ...entry, stage: 'rival', depth: 1, resume: { game, trial, key: crypto.randomUUID() } },
        '',
      );
    },
    { game: year, trial: startTrial(year) },
  );
  // The restored challenge has been cancelled. Only new challenges reach the worker.
  await page.route('**/campaign/rivals', (route) =>
    route.fulfill({ status: 202, json: { id: 'restored' } }),
  );
  await page.route('**/campaign/rivals/restored', async (route) => {
    await page.locator('.future').waitFor();
    await route.fulfill({ json: { status: 'cancelled' } });
  });
  await page.goto(new URL('/', webUrl).href);
  await page.waitForFunction(() => history.state?.screen === 'game' && !history.state.stage);
  await page.unroute('**/campaign/rivals');
  await page.unroute('**/campaign/rivals/restored');
  await page.getByRole('button', { name: title, exact: true }).click();
}
