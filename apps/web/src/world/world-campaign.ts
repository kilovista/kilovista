// SPDX-FileCopyrightText: 2026 Kilovista contributors
// SPDX-License-Identifier: Apache-2.0

import { cachedReads, deadline } from '../api/reads';
import {
  ApiError,
  createKilovistaClient,
  type CampaignError,
  type CampaignPlan,
} from '../api/client';

export type { CampaignItem as Item, CampaignSeason as Season } from '../api/client';
export type Selection = Pick<CampaignPlan, 'season' | 'owned' | 'full' | 'spread' | 'fee'>;

export function planKey({ season, owned, full, spread }: Selection) {
  return [season, full ? 'full' : 'half', spread ? 'spread' : 'sync', ...owned.toSorted()].join(
    '-',
  );
}

export function failure(error: unknown) {
  const body = error instanceof ApiError ? (error.body as CampaignError | null) : null;
  return body?.code === 'campaign-plan-invalid' ? 'invalid' : 'retry';
}

export async function loadCampaign(signal?: AbortSignal) {
  const client = createKilovistaClient(location.origin);
  const rules = await client.getCampaignRules(deadline(signal));
  // My years starts a fresh game synchronously from this plan.
  const first = planKey({
    season: rules.seasons[0]!.season,
    owned: [],
    full: false,
    spread: false,
    fee: 0,
  });
  const source = cachedReads(async (key, signal) => {
    const plan = await client.getCampaignPlan(key, deadline(signal));
    if (planKey(plan) !== key) {
      throw new Error('Unexpected campaign plan');
    }
    return plan;
  }, first);
  return { rules, ...source };
}
