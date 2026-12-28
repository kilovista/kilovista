// SPDX-FileCopyrightText: 2026 Kilovista contributors
// SPDX-License-Identifier: Apache-2.0

import { i18n } from '../../i18n';
import { expect } from 'vitest';
import type { CaseChoice, CaseReplay } from '../../api/client';
import { hint } from './case-hint';

function onSide({ setting, position, way }: NonNullable<ReturnType<typeof hint>>) {
  return (c: CaseChoice) =>
    way === 0
      ? c.positions[setting] !== position
      : Math.sign(c.positions[setting]! - position) === way;
}

export function checkHints(data: Pick<CaseReplay, 'id' | 'choices' | 'goals'>) {
  const wins = data.choices.filter((c) => c.scores.every((s) => s.earned));
  let common = wins;
  for (const choice of data.choices) {
    const fix = hint(data, choice);
    if (wins.includes(choice)) {
      expect(fix).toBeUndefined();
      continue;
    }
    expect(fix).toBeDefined();
    const follows = onSide(fix!);
    expect(wins.some(follows)).toBe(true);
    common = common.filter(follows);
  }
  expect(common.length).toBeGreaterThan(0);

  // Keep all earlier constraints. Each hint must eliminate the current loss,
  // while leaving a reachable solution even if we take the first legal step.
  for (const start of data.choices) {
    let choice = start;
    let available = data.choices;
    while (!wins.includes(choice)) {
      const fix = hint(data, choice)!;
      const { setting } = fix;
      const previous = choice;
      const remaining = available.filter(onSide(fix));
      expect(remaining.length).toBeLessThan(available.length);
      const moves = remaining.filter((c) =>
        c.positions.every((p, i) => i === setting || p === previous.positions[i]),
      );
      expect(moves.length).toBeGreaterThan(0);
      choice = moves[0]!;
      available = remaining;
    }
    expect(wins).toContain(choice);
  }
}

export function checkTip(root: HTMLElement, tip: readonly [string, string?] | null) {
  const text = i18n.getResourceBundle(i18n.language, 'world').outcome;
  const expected =
    tip &&
    text.hint +
      ': ' +
      text[tip[0] as keyof typeof text]
        .replace('{{frostStart}}', '17:00')
        .replace('{{frostEnd}}', '20:00')
        .replace('{{value}}', tip[1] ?? '');
  expect(root.querySelector('.outcome-hint')?.textContent.replaceAll('\u00a0', ' ') ?? null).toBe(
    expected,
  );
}
