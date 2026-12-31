// SPDX-FileCopyrightText: 2026 Kilovista contributors
// SPDX-License-Identifier: Apache-2.0

import { afterEach, expect, it, vi } from 'vitest';
import { gameEntry, backBy, pushStage } from './game-history';
import { resumeRun } from '../world/game/use-rival';
import { finishedYear } from '../world/game/finished-year.test-support';
import { startTrial } from '../world/game/finale-state';

afterEach(() => {
  vi.restoreAllMocks();
  history.replaceState(null, '', '/');
});

it.each([
  null,
  'elsewhere',
  { screen: 'foreign' },
  { depth: NaN },
  { depth: -1 },
  { listDepth: 0 },
  { attempt: { version: '1' } },
  { watched: { number: 0 } },
  { stage: 'day', number: 1001 },
  { stage: 'day' },
  { stage: 'rival' },
  { stage: 'rival', resume: { game: {}, trial: {}, key: 'x' } },
])('ignores malformed entry %j', (state) => {
  history.replaceState(state, '');
  expect(gameEntry()).toEqual({});
  expect(resumeRun()).toBeUndefined();
});

it('bounds traversal and never sends go(0) for an incomplete stack', () => {
  const go = vi.spyOn(history, 'go').mockImplementation(() => {});
  for (const invalid of [NaN, 0, -1, 0.5, history.length, Infinity]) {
    expect(backBy(invalid)).toBe(false);
  }
  expect(go).not.toHaveBeenCalled();
  pushStage('plan');
  expect(gameEntry()).toMatchObject({ stage: 'plan', depth: 1 });
  expect(backBy(1)).toBe(true);
  expect(go).toHaveBeenCalledWith(-1);
});

it('restores a complete rival game but rejects incomplete nested values', () => {
  const game = finishedYear(1);
  const resume = { game, key: 'key', trial: startTrial(game) };
  pushStage('rival', { resume });
  expect(resumeRun()).toEqual(resume);
  for (const patch of [
    { key: ' ' },
    { game: { ...game, rules: null } },
    { game: { ...game, history: [null, null, null, null] } },
    { game: { ...game, plan: { ...game.plan, days: [null, null, null, null] } } },
    { trial: { ...resume.trial, rules: { ...resume.trial.rules, starLimits: [] } } },
    { trial: { ...resume.trial, summary: { safe: 1000, days: '.', causes: [] } } },
    { trial: { ...resume.trial, added: ['BA', 'BA'] } },
    { trial: { ...resume.trial, effects: [null] } },
    { trial: { ...resume.trial, tab: 'unrelated' } },
    { trial: { ...resume.trial, seasons: [null] } },
    { trial: { ...resume.trial, seed: 0 } },
  ]) {
    history.replaceState({ stage: 'rival', resume: { ...resume, ...patch } }, '');
    expect(resumeRun()).toBeUndefined();
  }
});
