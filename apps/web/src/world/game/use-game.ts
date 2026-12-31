// SPDX-FileCopyrightText: 2026 Kilovista contributors
// SPDX-License-Identifier: Apache-2.0

import { gameEntry, pushStage } from '../../navigation/game-history';
import type { Archive, Launch } from './Years';
import { resumeRun } from './use-rival';
import { useFinale } from './use-finale';
import { useForecastClock } from './use-forecast-clock';
import { useEffectEvent, useCallback, useEffect, useState } from 'react';
import { matchesCampaign, useSession } from './use-session';
import { eveningStep } from '../world-clock';
import { useReadScope } from './use-read-scope';
import { useTutorial } from './use-tutorial';
import { failure, loadCampaign, planKey } from '../world-campaign';
import type { Action, Game } from './world-game';
import type { District } from '../world-preview';

function newSeed() {
  return 1 + Math.floor(Math.random() * 2147483647);
}
type Session = {
  game: Game;
  ui: typeof import('./WorldGame');
  future: typeof import('./Finale');
  library: typeof import('./Years');
  source: Awaited<ReturnType<typeof loadCampaign>>;
};

async function prepareCampaign(signal: AbortSignal) {
  const [ui, future, library, source] = await Promise.all([
    import('./WorldGame'),
    import('./Finale'),
    import('./Years'),
    loadCampaign(signal),
  ]);
  const { rules, read } = source;
  const plan = await read(planKey(ui.initial(rules)), signal);
  return { ui, future, library, source, plan };
}

export function useGame(
  district: District | undefined,
  initialStep = eveningStep,
  search = location.search,
) {
  const [session, set] = useState<Session>();
  const version = session?.source.rules.version;
  const { entry, screen, welcome, enter, help, generation, dismiss, abandon, status, statusTo } =
    useSession(search, version);
  const visible = screen === 'game';
  const library = screen === 'years' || screen === 'archive';
  const [archive, select] = useState<Archive>();

  const { forecast, scrub } = useForecastClock(session?.game, visible, initialStep);
  const send = useCallback((action: Action, reminder?: Game['reminder']) => {
    const seed = action === 'again' ? newSeed() : 1;
    set((old) => {
      if (!old) {
        return old;
      }
      const next = old.ui.advance(old.game, action);
      const game = action === 'again' ? { ...next, seed, reminder } : next;
      if (game === old.game) {
        return old;
      }
      if (game.selection === old.game.selection) {
        return { ...old, game };
      }
      const plan = old.source.cached(planKey(game.selection));
      return { ...old, game: plan ? { ...game, plan } : game };
    });
  }, []);
  useEffect(() => {
    if (!visible || !session || session.game.error || session.ui.ready(session.game)) {
      return;
    }
    const controller = new AbortController();
    const { signal } = controller;
    const { game, source } = session;
    function settle(change: Partial<Game>) {
      if (signal.aborted) {
        return;
      }
      set((old) => (old?.game === game ? { ...old, game: { ...game, ...change } } : old));
    }
    void source.read(planKey(game.selection), signal).then(
      (plan) => settle({ plan }),
      (error: unknown) => settle({ error: failure(error) }),
    );
    return () => controller.abort();
  }, [session, visible]);
  const advise = useEffectEvent((signal: AbortSignal) => {
    if (!session || session.game.phase !== 'result') {
      return;
    }
    const { game, source, ui } = session;
    void ui
      .seasonAdvice(game, (key) => source.read(key, signal))
      .then((advice) => {
        if (signal.aborted) {
          return;
        }
        set((old) => {
          if (!old) {
            return old;
          }
          const current = old.game;
          const sameResult = current.phase === 'result' && current.selection === game.selection;
          const followingPlan =
            current.phase === 'plan' && current.history.at(-1)?.selection === game.selection;
          return sameResult || followingPlan
            ? { ...old, game: { ...current, advice: advice ?? null } }
            : old;
        });
      });
  });
  // A hint for a finished season can still arrive during planning for the next one.
  const result =
    session?.game.phase === 'result'
      ? session.game.selection
      : session?.game.history.at(-1)?.selection;
  useEffect(() => {
    if (!visible || !result) {
      return;
    }
    const controller = new AbortController();
    advise(controller.signal);
    return () => controller.abort();
  }, [result, visible]);
  const lesson = useTutorial(visible);
  const beginRead = useReadScope();
  const finale = useFinale((hint) => send('again', hint), entry, version);
  type Campaign = Awaited<ReturnType<typeof prepareCampaign>>;
  async function load(open: (campaign: Campaign) => void, onError: (error: unknown) => void) {
    const signal = beginRead();
    const origin = location.href;
    const request = generation.current;
    statusTo('loading');
    try {
      const campaign = await prepareCampaign(signal);
      if (!signal.aborted && origin === location.href && generation.current === request) {
        open(campaign);
      }
    } catch (error) {
      if (!signal.aborted && request === generation.current) {
        onError(error);
      }
    }
  }

  function show(next: 'years' | 'game', session: Session) {
    lesson.close();
    enter(next);
    set(session);
    statusTo('start');
  }

  function start(next: 'years' | 'game') {
    return load(
      ({ plan, ...campaign }) => {
        const game = { ...campaign.ui.begin(campaign.source.rules, plan), seed: newSeed() };
        show(next, { ...campaign, game });
      },
      (error) => {
        if (visible) {
          history.back();
        }
        statusTo(failure(error));
      },
    );
  }

  function resume(saved: NonNullable<ReturnType<typeof resumeRun>>) {
    return load(({ source, ui, future, library }) => {
      if (!matchesCampaign(source.rules.version)) {
        abandon();
        return;
      }
      finale.start(saved.trial);
      finale.rival.resume(saved);
      show('game', { game: saved.game, source, ui, future, library });
    }, abandon);
  }

  const openYears = () => start('years');
  const launch = useEffectEvent(() => {
    const saved = resumeRun();
    if (library && !session) {
      void openYears();
      return;
    }
    if (saved && visible && !session) {
      void resume(saved);
    }
  });
  useEffect(() => {
    const id = window.setTimeout(launch, 0);
    return () => window.clearTimeout(id);
  }, [library, session]);
  const end = () => history.back();
  function current() {
    if ((!visible && !library) || !session || !district) {
      return;
    }
    const frame = session.ui.frame(session.game, district, forecast, end);
    if (library) {
      const launch: Launch = (game, trial, mode) => {
        set({ ...session, game });
        enter('game');
        finale.start(trial);
        if (trial) {
          if (mode === 'rival') {
            pushStage('plan');
            pushStage('result', { attempt: { ...trial, stored: true } });
            finale.rival.challenge(game, trial);
          } else if (mode === 'day') {
            history.replaceState({ ...gameEntry(), stage: 'day', depth: 0, watched: trial }, '');
          } else {
            pushStage('plan');
          }
        }
      };
      return {
        ...frame,
        district: session.ui.project(district, session.game.plan.days[0]!),
        step: eveningStep,
        ...session.library.yearFrame(
          session.source,
          session.game,
          screen === 'archive' ? session.library.currentArchive(archive) : undefined,
          (value) => {
            select(value);
            if (screen === 'years' || !archive || !session.library.currentArchive(archive)) {
              enter('archive');
            }
          },
          launch,
        ),
      };
    }
    const future =
      finale.active && session.future.futureFrame(session.game, district, finale.active);
    return { ...frame, ...future, futurePanel: future?.futurePanel };
  }
  const active = current();
  function tutorial() {
    enter('game');
    set(undefined);
    lesson.open();
  }
  function autumn() {
    if (status !== 'loading') {
      return start('game');
    }
  }
  return {
    active,
    library,
    openYears,
    finale,
    welcome,
    help,
    dismiss,
    reopened: screen === 'welcome',
    how: () => enter('welcome'),
    status,
    send,
    tutorial,
    autumn,
    scrub,
    ...lesson,
    lesson: visible ? lesson.lesson : undefined,
  };
}
