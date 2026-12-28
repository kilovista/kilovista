// SPDX-FileCopyrightText: 2026 Kilovista contributors
// SPDX-License-Identifier: Apache-2.0

import { useEffectEvent, useEffect, useRef, useState } from 'react';
import { resumeRun } from './use-rival';

const key = 'kilovista.welcome';
let remembered = false;

export function firstVisit(search: string) {
  if (search || remembered || history.state?.freePlay || history.state?.screen === 'start') {
    return false;
  }
  try {
    return localStorage.getItem(key) !== 'shown';
  } catch {
    return true;
  }
}

function remember() {
  try {
    localStorage.setItem(key, 'shown');
  } catch {
    remembered = true;
  }
}

type Screen = 'start' | 'first' | 'welcome' | 'game' | 'years' | 'archive';

function savedList(screen: Screen = history.state?.screen) {
  return ['years', 'archive'].includes(screen);
}
// Each reloaded archive can leave another list entry between here and Start.
function archiveHistory(next: Screen) {
  if (next === 'archive') {
    return { listDepth: (history.state.listDepth ?? 1) + 1 };
  }
  if (next === 'game' && savedList()) {
    return { archiveDepth: history.state.listDepth ?? 1 };
  }
  return {};
}
// End game can return to an archive. The logo always leaves that archive too.
export function gameHome(end: () => void) {
  const { archiveDepth, depth = 0 } = history.state ?? {};
  if (archiveDepth) {
    history.go(-(archiveDepth + 1 + depth));
  } else {
    end();
  }
}

export function matchesCampaign(version: string | undefined) {
  const { attempt, watched, resume } = history.state ?? {};
  return (
    (!attempt || (!!version && attempt.version === version)) &&
    (!watched || (!!version && watched.version === version)) &&
    (!resume ||
      (!!version && resume.game.rules.version === version && resume.trial.version === version))
  );
}

export function useSession(search: string, version?: string) {
  const [screen, show] = useState<Screen>(() =>
    resumeRun() ? 'game' : savedList() ? 'years' : firstVisit(search) ? 'first' : 'start',
  );
  const entry = useRef<string | undefined>(resumeRun() ? history.state.riverside : undefined);
  const [status, statusTo] = useState<'start' | 'loading' | 'retry' | 'invalid'>('start');
  const generation = useRef(0);
  const initialEntry = useRef(history.state);
  const subscribed = useRef(false);
  const help = useRef<HTMLButtonElement>(null);
  const welcome = screen === 'first' || screen === 'welcome';

  function enter(next: 'welcome' | 'game' | 'years' | 'archive') {
    if (screen === 'game' || (screen === next && next !== 'archive')) {
      return;
    }
    if (welcome) {
      remember();
    }
    generation.current++;
    statusTo('start');
    if (!entry.current || !savedList(screen)) {
      entry.current = crypto.randomUUID();
    }
    const state = {
      riverside: entry.current,
      screen: next,
      ...archiveHistory(next),
    };
    if (new URLSearchParams(location.search).has('case')) {
      history.replaceState(state, '', location.pathname);
    } else if (screen === 'welcome') {
      history.replaceState(state, '');
    } else {
      history.pushState(state, '');
    }
    show(next);
  }

  function abandon() {
    entry.current = undefined;
    show('start');
    statusTo('start');
    history.back();
  }

  function dismiss() {
    if (screen === 'first') {
      generation.current++;
      statusTo('start');
      remember();
      show('start');
    } else {
      history.back();
    }
  }

  const closeOnEscape = useEffectEvent(dismiss);
  useEffect(() => {
    function restore() {
      generation.current++;
      statusTo('start');
      if (welcome) {
        remember();
      }
      const state = history.state;
      if (savedList() && entry.current !== state.riverside) {
        // The list can be rebuilt from storage. Its game is no longer in memory.
        show('years');
        return;
      }
      if (!matchesCampaign(version)) {
        entry.current = undefined;
      }
      const same = entry.current && state?.riverside === entry.current;
      show(same ? state.screen : 'start');
    }
    function escape(event: KeyboardEvent) {
      if (screen === 'start' || event.key !== 'Escape' || event.defaultPrevented) {
        return;
      }
      closeOnEscape();
    }
    window.addEventListener('popstate', restore);
    // Forward can land between the initial render and this subscription.
    if (!subscribed.current) {
      subscribed.current = true;
      if (initialEntry.current !== history.state) {
        restore();
      }
    }
    window.addEventListener('keydown', escape);
    if (welcome) {
      window.addEventListener('pagehide', remember);
    }
    return () => {
      window.removeEventListener('popstate', restore);
      window.removeEventListener('keydown', escape);
      window.removeEventListener('pagehide', remember);
    };
  }, [screen, welcome, version]);

  const previous = useRef(screen);
  useEffect(() => {
    if (screen === 'start' && (previous.current === 'welcome' || previous.current === 'first')) {
      help.current?.focus();
    }
    previous.current = screen;
  }, [screen]);

  return { entry, screen, welcome, enter, help, generation, dismiss, abandon, status, statusTo };
}
