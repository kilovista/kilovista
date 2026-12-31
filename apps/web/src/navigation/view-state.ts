// SPDX-FileCopyrightText: 2026 Kilovista contributors
// SPDX-License-Identifier: Apache-2.0

import { caseId } from '../world/game/case-id';
import { ownsQuery } from './owned-query';

const cases = new Set<string>(Object.values(caseId));

export function worldEstateRequested(params: URLSearchParams): boolean {
  if (cases.has(params.get('case') ?? '')) {
    return ownsQuery(params, ['case']);
  }
  const world = params.get('world');
  return (
    (world === 'estate' || world === 'district') &&
    (!params.has('level') || (world === 'district' && params.get('level') === 'block')) &&
    ownsQuery(params, ['world', 'level', 'estate', 'house', 'night', 'timers', 'battery'])
  );
}
