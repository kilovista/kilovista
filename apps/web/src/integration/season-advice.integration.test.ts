// SPDX-FileCopyrightText: 2026 Kilovista contributors
// SPDX-License-Identifier: Apache-2.0
// @vitest-environment node

import { expect, test } from 'vitest';
import { createKilovistaClient } from '../api/client';
import { seasonAdvice } from '../world/game/season-advice';
import { advance, begin, initial, option, score } from '../world/game/world-game';
import { forecastTone } from '../world/world-mood';
import { planKey } from '../world/world-campaign';

const base = import.meta.env.VITE_KILOVISTA_API_BASE_URL;
test.skipIf(!base)(
  'each passive loss suggests a change that lowers the next test peak',
  async () => {
    const api = createKilovistaClient(base);
    const rules = await api.getCampaignRules();
    const read = (key: string) => api.getCampaignPlan(key);
    let game = begin(rules, await read(planKey(initial(rules))));
    for (const { season } of rules.seasons) {
      expect(game.season).toBe(season);
      game = advance(advance(game, 'play'), 'skip');
      const change = await seasonAdvice(game, read);
      game = advance(game, 'next');
      if (game.phase === 'final') {
        break;
      }
      game.plan = await read(planKey(game.selection));
      expect(change).toBeDefined();
      const selection = option(game, change!).candidate!;
      const plan = await read(planKey(selection));
      expect(score({ ...game, selection, plan }).worst.worstRelativeLoading).toBeLessThan(
        score(game).worst.worstRelativeLoading,
      );
    }
    expect(game.history).toHaveLength(4);
  },
);

test.skipIf(!base)(
  'compares timers and breaks a spring peak tie in favour of free charging',
  async () => {
    const api = createKilovistaClient(base);
    const rules = await api.getCampaignRules();
    const read = (key: string) => api.getCampaignPlan(key);
    const autumn = await read('AUTUMN-full-sync');
    let game = begin(rules, autumn);
    game.selection = { ...initial(rules), full: true };
    game = advance(advance(game, 'play'), 'skip');
    expect(await seasonAdvice(game, read)).toBe('spread');
    game = advance(advance(game, 'next'), 'CA');
    game.plan = await read(planKey(game.selection));
    game = advance(advance(game, 'play'), 'skip');
    expect((await read('SPRING-half-sync-CA')).worstDraw).toBeCloseTo(
      (await read('SPRING-full-sync-CA-CB')).worstDraw,
      9,
    );
    expect(await seasonAdvice(game, read)).toBe('full');
  },
);

test.skipIf(!base)(
  'signed map tones agree with all four site risks at their own peaks',
  async () => {
    const api = createKilovistaClient(base);
    for (const key of [
      'AUTUMN-half-sync',
      'AUTUMN-half-sync-BA',
      'WINTER-half-sync',
      'SPRING-half-sync',
      'SUMMER-half-sync',
      'SUMMER-half-sync-BA-CA-IA-TB',
    ]) {
      const { hardDay } = await api.getCampaignPlan(key);
      for (const { readings, step, risk } of Object.values(hardDay.sites)) {
        expect(forecastTone(readings[step]!)).toBe(
          { SAFE: 'normal', EDGE: 'high', OVER: 'overload' }[risk],
        );
      }
    }
  },
);
