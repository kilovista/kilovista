// SPDX-FileCopyrightText: 2026 Kilovista contributors
// SPDX-License-Identifier: Apache-2.0

import { caseId } from './case-id';
import { getPreferences } from '../../i18n/preferences';
import type { CaseChoice, CaseReplay } from '../../api/client';
import type { resources } from '../../i18n/resources';
import type { Presentation } from './cases';
import type { Session } from './use-case';

type Fix = readonly [number, -1 | 0 | 1, keyof typeof resources.en.world.outcome];
const fixes: Record<string, Record<string, Fix[]>> = {
  [caseId.cars]: {
    overload: [[0, 0, 'limit']],
    shared: [[0, 0, 'slack']],
    priority: [[0, 0, 'slack']],
    late: [[1, -1, 'earlier']],
    expensive: [[1, 1, 'later']],
  },
  [caseId.frost]: {
    cold: [
      [0, 1, 'more'],
      [1, -1, 'on'],
    ],
    hot: [[0, -1, 'less']],
    overload: [[1, 1, 'below']],
  },
  [caseId.roof]: {
    export: [[1, -1, 'remove']],
    generation: [[1, 1, 'add']],
    evening: [[0, 0, 'turn']],
  },
  [caseId.bakery]: {
    overload: [[1, 1, 'raise']],
    route: [[0, -1, 'earlier']],
    budget: [
      [1, -1, 'lower'],
      [0, 1, 'later'],
    ],
  },
  [caseId.nurse]: {
    shortfall: [[1, 1, 'keep']],
    overload: [[0, 1, 'later']],
    savings: [
      [1, -1, 'give'],
      [0, -1, 'earlier'],
    ],
  },
};

export function severalShort(choice: CaseChoice, limit: number) {
  const cars = choice.scores[1];
  return cars?.cause === failure(choice) && !!cars?.cause && cars.value < limit - 1;
}

function failure(choice: CaseChoice | undefined) {
  return choice?.scores.find((s) => !s.earned)?.cause;
}

// Tighter pump settings can leave the peak unchanged. Quote the last such limit.
function pumpLimit(choices: CaseChoice[], choice: CaseChoice, setting: number) {
  const cause = failure(choice)!;
  let position = choice.positions[setting]!;
  while (true) {
    const next = failure(
      choices.find((c) =>
        c.positions.every((p, i) => p === (i === setting ? position + 1 : choice.positions[i])),
      ),
    );
    if (next?.key !== cause.key || next.amount !== cause.amount) {
      return position;
    }
    position++;
  }
}

export function hint(data: Pick<CaseReplay, 'id' | 'choices' | 'goals'>, choice: CaseChoice) {
  const cause = failure(choice);
  if (!cause) {
    return;
  }
  const wins = data.choices.filter((c) => c.scores.every((s) => s.earned));
  if (!wins.length) {
    return;
  }
  const reason =
    data.id === caseId.cars && severalShort(choice, data.goals[1]!.limit) ? 'late' : cause.key;
  for (const [setting, way, key] of fixes[data.id]?.[reason] ?? []) {
    const position = choice.positions[setting]!;
    const sides = wins.map((c) => Math.sign(c.positions[setting]! - position));
    if (way === 0 ? sides.includes(0) : !sides.includes(way)) {
      continue;
    }
    const positionToQuote = key === 'below' ? pumpLimit(data.choices, choice, setting) : position;
    return { setting, way, position: positionToQuote, key };
  }
}

export function advice({ units, data, t, last, choice, phase }: Session, copy: Presentation) {
  const attempt = phase === 'result' ? choice : last;
  const fix = attempt && hint(data, attempt);
  if (!fix) {
    return;
  }
  const { key, setting, position } = fix;
  const control = copy.settings.find((s) => s.index === setting)!;
  if (key === 'below' && position === 0) {
    return t(getPreferences().clock === '12' ? 'outcome.pumpRange' : 'outcome.pump');
  }
  if (key === 'more' && position === 0) {
    return t('outcome.warm');
  }
  const value =
    key === 'more' || key === 'less'
      ? units.difference(Number(data.settings[setting]!.values[position]))
      : control.labels[position];
  return t(`outcome.${key}`, { value });
}
