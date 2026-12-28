// SPDX-FileCopyrightText: 2026 Kilovista contributors
// SPDX-License-Identifier: Apache-2.0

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

export async function loadCampaign() {
  const client = createKilovistaClient(location.origin, (url, options) =>
    fetch(url, { ...options, signal: AbortSignal.timeout(15000) }),
  );
  const rules = await client.getCampaignRules();
  // My years starts a fresh game synchronously from this plan.
  const first = planKey({
    season: rules.seasons[0]!.season,
    owned: [],
    full: false,
    spread: false,
    fee: 0,
  });
  const cache = new Map<string, { pending: Promise<CampaignPlan>; plan?: CampaignPlan }>();
  const cached = (key: string) => cache.get(key)?.plan;
  function read(key: string) {
    const hit = cache.get(key);
    if (hit) {
      return hit.pending;
    }
    const pending = client.getCampaignPlan(key).then((plan) => {
      if (planKey(plan) !== key) {
        throw new Error('Unexpected campaign plan');
      }
      const entry = cache.get(key);
      if (entry?.pending === pending) {
        entry.plan = plan;
      }
      return plan;
    });
    cache.set(key, { pending });
    if (cache.size > 32) {
      const keys = cache.keys();
      const oldest = keys.next().value!;
      cache.delete(oldest === first ? keys.next().value! : oldest);
    }
    void pending.catch(() => {
      if (cache.get(key)?.pending === pending) {
        cache.delete(key);
      }
    });
    return pending;
  }
  return { rules, read, cached };
}
