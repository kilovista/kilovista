// SPDX-FileCopyrightText: 2026 Kilovista contributors
// SPDX-License-Identifier: Apache-2.0

import { useEffect, useMemo, useState } from 'react';
import { savedWorld, type Scenario, type District, type WorldSource } from './world-preview';
import type { View } from './world-view';

type Pair = { result: District; baseline: District };

function comparison(request: Scenario): Scenario {
  return { ...request, timers: 'SYNCHRONISED' };
}

function savedPair(request: Scenario): Pair | undefined {
  const result = savedWorld(request);
  if (!result) {
    return undefined;
  }
  const baseline = request.timers === 'SYNCHRONISED' ? result : savedWorld(comparison(request))!;
  return { result, baseline };
}

async function loadPair(source: WorldSource, request: Scenario, signal: AbortSignal) {
  const current = source.load(request, signal);
  const reference =
    request.timers === 'SYNCHRONISED' ? current : source.load(comparison(request), signal);
  const [result, baseline] = await Promise.all([current, reference]);
  return { result, baseline };
}

export function useWorldResults(source: WorldSource, view: View) {
  const { nightShare, timers, batteryShare } = view;
  const [attempt, retry] = useState(0);
  const selection = useMemo(() => {
    const request = { nightShare, timers, batteryShare } satisfies Scenario;
    const saved = savedPair(request);
    const nearest =
      saved ??
      savedPair({
        ...request,
        batteryShare: 0,
        nightShare: Math.round(nightShare * 2) / 2,
      })!;
    return { request, saved, nearest, attempt };
  }, [nightShare, timers, batteryShare, attempt]);
  const [last, setLast] = useState<{ selection: typeof selection; pair: Pair }>();
  const [failed, setFailed] = useState<typeof selection>();
  if (selection.saved && last?.selection !== selection) {
    setLast({ selection, pair: selection.saved });
  }
  useEffect(() => {
    const { request, saved } = selection;
    if (saved) {
      return;
    }
    const controller = new AbortController();
    const { signal } = controller;
    function fail() {
      if (!signal.aborted) {
        setFailed(selection);
        controller.abort();
      }
    }
    const deadline = setTimeout(fail, 60_000);
    const timer = setTimeout(() => {
      void loadPair(source, request, signal)
        .then((pair) => {
          if (!signal.aborted) {
            setLast({ selection, pair });
          }
        }, fail)
        .finally(() => clearTimeout(deadline));
    }, 300);
    return () => {
      clearTimeout(timer);
      clearTimeout(deadline);
      controller.abort();
    };
  }, [selection, source]);

  const pair = selection.saved ?? last?.pair ?? selection.nearest;
  return {
    ...pair,
    pending: !selection.saved && last?.selection !== selection && failed !== selection,
    unavailable: failed === selection,
    retry: () => retry(attempt + 1),
  };
}
