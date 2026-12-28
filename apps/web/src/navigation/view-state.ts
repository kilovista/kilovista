// SPDX-FileCopyrightText: 2026 Kilovista contributors
// SPDX-License-Identifier: Apache-2.0

import { findCase } from '../world/game/cases';
import { ownsQuery } from './owned-query';

export function worldEstateRequested(params: URLSearchParams): boolean {
  if (findCase(params.get('case'))) {
    return ownsQuery(params, ['case']);
  }
  const world = params.get('world');
  return (
    (world === 'estate' || world === 'district') &&
    (!params.has('level') || (world === 'district' && params.get('level') === 'block')) &&
    ownsQuery(params, ['world', 'level', 'estate', 'house', 'night', 'timers', 'battery'])
  );
}
