// SPDX-FileCopyrightText: 2026 Kilovista contributors
// SPDX-License-Identifier: Apache-2.0

import { useCallback, useState } from 'react';

function readBest(id: string) {
  const key = 'kilovista.cases.' + id;
  try {
    const stored = localStorage.getItem(key);
    if (stored === null || !/^[0-3]$/.test(stored)) {
      return -1;
    }
    return Number(stored);
  } catch {
    return -1;
  }
}

export function useBest(id = 'house') {
  const key = 'kilovista.cases.' + id;
  const [scores, set] = useState<Record<string, number>>({});
  const bestFor = (key: string) => scores[key] ?? readBest(key);
  const record = useCallback(
    (score: number) => {
      const value = Math.max(score, readBest(id));
      set((previous) => ({ ...previous, [id]: Math.max(previous[id] ?? -1, value) }));
      try {
        localStorage.setItem(key, String(value));
      } catch {
        // The score still follows the player back to the map.
      }
    },
    [id, key],
  );
  return { best: bestFor(id), bestFor, record };
}
