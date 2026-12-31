// SPDX-FileCopyrightText: 2026 Kilovista contributors
// SPDX-License-Identifier: Apache-2.0

import { gameEntry } from '../navigation/game-history';
import { PrimaryButton } from '../ui/PrimaryButton';
import { Slider } from '../ui/Slider';
import {
  lazy,
  Suspense,
  memo,
  useCallback,
  useMemo,
  useLayoutEffect,
  useEffect,
  useRef,
  useState,
  type RefObject,
} from 'react';
import { usePreferences } from '../i18n/preferences';
import { useTranslation } from 'react-i18next';
import { UiIcon } from '../ui/UiIcon';
import { AppHeader } from '../ui/AppHeader';
import { BackLink } from '../ui/BackLink';
import { PageLayout } from '../ui/PageLayout';
import { WorldGridPanel } from './WorldGridPanel';
import { WorldLayers } from './WorldLayers';
import { WorldScene } from './WorldScene';
import { WorldTimeline } from './WorldTimeline';
import { useWorldClock } from './world-clock';
import {
  worldInstant,
  timerModes,
  type WorldHouse,
  type District,
  type WorldSource,
} from './world-preview';
import { address, readView, type View } from './world-view';
import { DistrictPanel } from './WorldDistrict';
import { LiveWorldSource } from './world-source';
import { useWorldResults, type Pair } from './use-world-results';
import type { Night } from './game/use-tutorial';
import { Welcome } from './game/Welcome';
import { useGame } from './game/use-game';
import { CaseHeader } from './game/CaseHeader';
import { TutorialPanel } from './game/Tutorial';
import './WorldEstate.css';
import './WorldDistrict.css';
import './Riverside.css';
import './WorldStart.css';
import './game/Welcome.css';
import { useWorldHistory } from './change-level';
import { BlockPanel, BlockSystems, blockReading } from './WorldBlock';
import { BlockScene } from './BlockScene';
import './WorldBlock.css';
import './game/WorldGame.css';
import './game/Tutorial.css';

import { cases } from './game/cases';
import { CaseEntries, nextCase, type Entry } from './game/CaseParts';
import { years } from './game/year-store';
import { useBest } from './game/use-best';
import { PageLoading } from '../ui/PageLoading';

const Case = lazy(() => import('./game/Case'));

function projectWorld(result: District, baseline: District, estate: View['estate']) {
  return estate
    ? { run: result[estate], baseline: baseline[estate] }
    : { district: result, baseline };
}

function useWorldView(source: WorldSource, search: string) {
  const [{ view, previous }, navigate] = useState<{ view: View; previous?: Pair }>(() => ({
    view: readView(search),
  }));
  const { block } = view;
  const [recent, setRecent] = useState<number>();
  const { estate } = view;
  const { result, baseline, pending, unavailable, retry } = useWorldResults(source, view, previous);
  // Keep the last displayed pair during a remote read, including a bundled day.
  const setView = useCallback(
    (next: View) => navigate({ view: next, previous: { result, baseline } }),
    [result, baseline],
  );
  const projection = projectWorld(result, baseline, estate);
  const { run } = projection;
  const focusedHouse = run && view.house !== undefined ? run.houses[view.house] : undefined;
  const houseId = focusedHouse?.id;
  const picker = useRef<HTMLSelectElement>(null);
  const change = useWorldHistory(view, setView);
  const selectHouse = useCallback(
    (house: number | undefined) => {
      if (house === undefined) {
        picker.current?.focus();
        setRecent(houseId);
      }
      change({ house });
    },
    [change, houseId],
  );
  const backToEstate = useCallback(() => selectHouse(undefined), [selectHouse]);
  const zoomOut = useCallback(() => {
    setRecent(undefined);
    change({ block: false, estate: undefined, house: undefined });
  }, [change]);
  useEffect(() => {
    const escape = (event: KeyboardEvent) => {
      if (event.key !== 'Escape' || event.defaultPrevented) {
        return;
      }
      if (houseId !== undefined) {
        backToEstate();
      } else if (estate || block) {
        zoomOut();
      }
    };
    window.addEventListener('keydown', escape);
    return () => window.removeEventListener('keydown', escape);
  }, [backToEstate, block, estate, houseId, zoomOut]);
  return {
    view,
    block,
    recent,
    ...projection,
    pending,
    unavailable,
    retry,
    focusedHouse,
    houseId,
    picker,
    change,
    selectHouse,
    backToEstate,
  };
}

const worldSource = new LiveWorldSource();

function currentBlock({ block, district, baseline }: WorldStep['state'], step: number) {
  return block && district ? blockReading(district, baseline, step) : undefined;
}

function worldStage(game: ReturnType<typeof useGame>, state: WorldStep['state'], landing: boolean) {
  if (landing) {
    const map = game.welcome ? 'welcome-map' : 'case-map';
    return { className: 'world-stage riverside-stage start-stage ' + map, news: null };
  }
  const { lesson, active } = game;
  if (lesson) {
    return { className: 'world-stage riverside-stage game-stage tutorial-stage', news: null };
  }

  if (active) {
    return { className: 'world-stage riverside-stage game-stage', news: active.news };
  }
  if (state.district && !state.block) {
    return { className: 'world-stage riverside-stage start-stage', news: <FirstVisitHint /> };
  }
  return { className: 'world-stage riverside-stage start-stage detail-stage', news: null };
}

function stageClock(
  { lesson, active }: ReturnType<typeof useGame>,
  step: number,
  playing: boolean,
  paused: boolean,
) {
  if (lesson) {
    const night = 'data' in lesson ? lesson : undefined;
    return { night, running: lesson.phase === 'play', current: night?.step ?? step };
  }
  if (active) {
    const running = active.game.phase === 'play' || !!active.game.watching;
    return { running, current: active.step };
  }
  return { running: playing && !paused, current: step };
}

function StageTimeline({
  game,
  dispatch,
  playing,
  current,
}: {
  game: ReturnType<typeof useGame>;
  dispatch: ReturnType<typeof useWorldClock>[1];
  playing: boolean;
  current: number;
}) {
  const { active, lesson } = game;
  if (lesson) {
    return null;
  }
  return (
    <WorldTimeline
      {...active?.timeline}
      playing={playing && !active?.timeline.locked}
      step={current}
      onToggle={active ? undefined : () => dispatch({ type: 'toggle' })}
      onScrub={active ? game.scrub : (value) => dispatch({ type: 'scrub', step: value })}
    />
  );
}

function inFreePlay(search: string) {
  return new URLSearchParams(search).has('world') || gameEntry().freePlay === true;
}

function useFreePlay(search: string) {
  const [exploring, setExploring] = useState(() => inFreePlay(search));
  useEffect(() => {
    const restore = () => setExploring(inFreePlay(location.search));
    window.addEventListener('popstate', restore);
    return () => window.removeEventListener('popstate', restore);
  }, []);

  function explore() {
    history.pushState({ freePlay: true }, '', '/');
    setExploring(true);
  }

  function goHome() {
    if (location.search) {
      history.pushState({ screen: 'start' }, '', '/');
      window.dispatchEvent(new PopStateEvent('popstate'));
    } else if (gameEntry().freePlay) {
      history.back();
    }
  }

  return { exploring, explore, goHome };
}

function leaveNight() {
  history.back();
}

function stageHeader(
  { lesson, active, welcome, dismiss }: ReturnType<typeof useGame>,
  { view, focusedHouse }: WorldStep['state'],
  step: number,
  onHome: () => void,
) {
  if (welcome) {
    return <AppHeader onHome={dismiss} />;
  }
  if (lesson) {
    return <CaseHeader leave={leaveNight} />;
  }
  return (
    active?.header ?? (
      <WorldHeader onHome={onHome} view={view} focusedHouse={focusedHouse} step={step} />
    )
  );
}

function gamePanel(game: ReturnType<typeof useGame>, district: WorldStep['state']['district']) {
  const { lesson, active, tutorial, autumn, send } = game;
  if (lesson) {
    return (
      <TutorialPanel
        leave={leaveNight}
        homes={district ? district.A.houses.length + district.B.houses.length : 0}
        lesson={lesson}
        autumn={autumn}
        send={game.nightAction}
        retry={tutorial}
      />
    );
  }
  return (
    active?.futurePanel ??
    (active && (
      <active.Panel open={game.finale.open} end={active.end} game={active.game} send={send} />
    ))
  );
}

function useNextAction(following: Entry | undefined, campaign: () => void) {
  const { t } = useTranslation('world');

  return following
    ? {
        icon: 'chevronRight' as const,
        title: t('cases.progress.nextCase', { name: following.title }),
        open: following.open,
      }
    : {
        icon: 'play' as const,
        title: t('game.start'),
        open: campaign,
      };
}

function useStart(state: WorldStep['state'], game: ReturnType<typeof useGame>, search: string) {
  const { district } = state;
  const { active, status, lesson, tutorial } = game;
  const { t } = useTranslation('world');
  const inCase = cases.find((c) => c.id === state.view.caseId);
  const { bestFor, record } = useBest(state.view.caseId);
  const { exploring, explore, goHome } = useFreePlay(search);
  const landing = !exploring && district && !state.block && !active && !lesson;
  const items: Entry[] = [
    {
      site: 'house',
      title: t('cases.homeSubtitle'),
      stars: game.best,
      icon: 'home',
      open: () => {
        tutorial();
        if (inCase) {
          state.change({ caseId: undefined });
        }
      },
    },
    ...cases.map((c) => ({
      site: c.site,
      title: t(c.title),
      stars: bestFor(c.id),
      icon: c.pin,
      open: () => state.change({ caseId: c.id }),
    })),
  ];
  const following = nextCase(items, inCase?.site);
  const next = useNextAction(following, () => {
    void game.autumn()?.then(() => {
      if (gameEntry().screen === 'game') {
        state.change({ caseId: undefined });
      }
    });
  });
  const entries = { items, disabled: status === 'loading' };

  const leave = () => leaveCase(state);
  const paused = [lesson, active, inCase, landing].some(Boolean);
  const pins = landing && <CaseEntries {...entries} pins />;
  return {
    inCase,
    landing,
    entries,
    next,
    skip: following?.open,
    record,
    explore,
    goHome,
    leave,
    paused,
    pins,
  };
}

export function WorldEstate({
  source = worldSource,
  search = location.search,
  initialSearch = search,
}: {
  source?: WorldSource;
  search?: string;
  initialSearch?: string;
}) {
  usePreferences();
  const state = useWorldView(source, search);
  const [energyFlow, setEnergyFlow] = useState(true);
  const [gridLimits, setGridLimits] = useState(true);
  const { district } = state;
  const game = useGame(district, undefined, initialSearch);
  const { active } = game;
  const { inCase, landing, entries, next, skip, record, explore, goHome, leave, paused, pins } =
    useStart(state, game, search);
  const { t } = useTranslation('world');
  const [{ step, playing }, dispatch] = useWorldClock(paused);
  const { night, running, current } = stageClock(game, step, playing, paused);

  const [hint, showHint] = useState(false);
  const reading = currentBlock(state, step);
  const onFloor = () => showHint(true);
  if (inCase) {
    return (
      <Suspense fallback={<PageLoading message={t('app.opening', { ns: 'common' })} />}>
        <Case key={inCase.id} item={inCase} leave={leave} record={record} next={next} skip={skip} />
      </Suspense>
    );
  }
  const panel = landing ? (
    <StartMenu state={state} game={game} entries={entries} explore={explore} />
  ) : (
    gamePanel(game, district)
  );
  const stage = worldStage(game, state, !!landing);
  return (
    <PageLayout
      header={stageHeader(game, state, step, goHome)}
      className="world-page"
      mainClassName={stage.className}
      headingId="world-heading"
    >
      <WorldViewport
        inert={game.welcome}
        pins={pins}
        state={state}
        active={active}
        running={running}
        night={night}
        step={current}
        gridLimits={!!active || gridLimits}
        energyFlow={!!active || energyFlow}
        reading={reading}
        hint={hint}
        showHint={showHint}
      />
      {stage.news}
      {!landing && !game.library && (
        <StageTimeline game={game} dispatch={dispatch} current={current} playing={playing} />
      )}
      {panel ?? (
        <>
          <WorldControls
            back={goHome}
            state={state}
            systems={reading && <BlockSystems reading={reading} onFloor={onFloor} hint={hint} />}
            energyFlow={energyFlow}
            gridLimits={gridLimits}
            setEnergyFlow={setEnergyFlow}
            setGridLimits={setGridLimits}
          />
          <WorldReadings state={state} step={step} gridLimits={gridLimits} reading={reading} />
        </>
      )}
    </PageLayout>
  );
}

type WorldStep = {
  state: ReturnType<typeof useWorldView>;
  step: number;
  gridLimits: boolean;
  reading: ReturnType<typeof blockReading> | undefined;
};

function StartMenu({
  state,
  game,
  entries,
  explore,
}: Pick<WorldStep, 'state'> & {
  game: ReturnType<typeof useGame>;
} & Pick<ReturnType<typeof useStart>, 'entries' | 'explore'>) {
  const { t } = useTranslation('world');
  const { help } = game;
  const count = years().length;
  if (game.welcome) {
    return <Welcome game={game} />;
  }
  return (
    <section className="case-menu" aria-labelledby="world-heading">
      <WorldHeading state={state} start />
      <PrimaryButton icon="play" disabled={entries.disabled} onClick={() => void game.autumn()}>
        {t(`game.${game.status}`)}
      </PrimaryButton>
      <div className="start-links">
        <button
          type="button"
          className="my-years"
          disabled={entries.disabled}
          onClick={() => void game.openYears()}
        >
          <UiIcon name="star" />
          {t('years.title')}
          {count > 0 && ' · ' + count}
        </button>
        <button ref={help} className="how" type="button" onClick={game.how}>
          <UiIcon name="info" />
          {t('welcome.how')}
        </button>
      </div>
      <h2>
        <UiIcon name="pin" />
        {t('cases.section')}
        <small>{t('cases.duration')}</small>
      </h2>
      <CaseEntries {...entries} />
      <button type="button" className="explore" onClick={explore}>
        <UiIcon name="sliders" />
        <span>
          <b>{t('cases.freePlay.title')}</b> <small>{t('cases.freePlay.hint')}</small>
        </span>
        <UiIcon name="chevronRight" />
      </button>
    </section>
  );
}

function tutorialScene(night: Night | undefined, district: WorldStep['state']['district']) {
  return night && district
    ? {
        estate: 'A' as const,
        run: district.A,
        house: district.A.houses[night.data.houseIndex],
        tutorial: night,
        district: undefined,
        onSelectHouse: () => {},
        gridLimits: false,
        energyFlow: false,
      }
    : undefined;
}

function sceneName({ estate, block }: View, tutorial: boolean) {
  if (tutorial) {
    return 'lesson.hud.house';
  }
  if (estate) {
    return estate === 'A' ? 'scene' : 'sceneB';
  }
  return block ? 'block' : 'riverside';
}

function WorldViewport({
  inert,
  pins,
  running,
  night,
  active,
  state,
  step,
  gridLimits,
  energyFlow,
  reading,
  hint,
  showHint,
}: WorldStep & {
  inert: boolean;
  pins: React.ReactNode;
  running: boolean;
  night: Night | undefined;
  active: ReturnType<typeof useGame>['active'];
  energyFlow: boolean;
  hint: boolean;
  showHint: (value: boolean) => void;
}) {
  const { t } = useTranslation('world');
  const viewport = useRef<HTMLElement>(null);
  const { view, run, district, focusedHouse, selectHouse, change } = state;
  const { estate } = view;
  const navigation = active
    ? {
        onBlock: active.stay,
        onEstate: active.stay,
        district: active.district,
        gameTags: active.tags,
        mood: active.mood,
      }
    : {
        district: undefined,
        gameTags: pins,
        onBlock: () => {
          showHint(false);
          change({ block: true });
        },
        onEstate: (id: NonNullable<View['estate']>) => change({ estate: id, house: undefined }),
      };
  const tutorial = tutorialScene(night, district);

  return (
    <figure
      inert={inert}
      ref={viewport}
      data-running={running}
      className="world-viewport"
      aria-label={t(sceneName(view, !!tutorial))}
    >
      {reading ? (
        <BlockScene
          running={running}
          reading={reading}
          step={step}
          energyFlow={energyFlow}
          gridLimits={gridLimits}
          onFloor={() => showHint(true)}
          hint={hint}
        />
      ) : (
        <WorldScene
          backdrop={inert}
          running={running}
          viewport={viewport}
          estate={estate}
          run={run ?? district.A}
          house={focusedHouse}
          onSelectHouse={selectHouse}
          step={step}
          energyFlow={energyFlow}
          gridLimits={gridLimits}
          {...navigation}
          district={navigation.district ?? district}
          {...tutorial}
        />
      )}
    </figure>
  );
}

function WorldReadings({ state, step, gridLimits, reading }: WorldStep) {
  const { run, baseline, focusedHouse, district, recent, backToEstate, selectHouse } = state;
  return run ? (
    <WorldGridPanel
      baseline={baseline}
      run={run}
      step={step}
      gridLimits={gridLimits}
      house={focusedHouse}
      recentHouse={!focusedHouse && recent !== undefined ? run.houses[recent] : undefined}
      onBack={backToEstate}
      onSelectHouse={selectHouse}
    />
  ) : reading ? (
    <BlockPanel reading={reading} />
  ) : (
    <DistrictPanel district={district} baseline={baseline} step={step} />
  );
}

const WorldHousePicker = memo(function WorldHousePicker({
  houses,
  picker,
  houseId,
  onSelect,
}: {
  houses: readonly WorldHouse[];
  picker: RefObject<HTMLSelectElement | null>;
  houseId: number | undefined;
  onSelect: (id: number | undefined) => void;
}) {
  const { t } = useTranslation('world');
  const car = t('labels.ev');
  const solar = t('labels.solar');
  return (
    <label className="world-house-picker" htmlFor="world-house">
      {t('chooseHouse')}
      <select
        ref={picker}
        id="world-house"
        value={houseId ?? ''}
        onChange={(event) => {
          const { value } = event.currentTarget;
          onSelect(value === '' ? undefined : Number(value));
        }}
      >
        <option value="">{t('wholeEstate')}</option>
        {houses.map(({ id, hasCar, hasPv }) => (
          <option key={id} value={id}>
            {[
              t('labelsDistrict.house', { number: id }),
              ...(hasCar ? [car] : []),
              ...(hasPv ? [solar] : []),
            ].join(' · ')}
          </option>
        ))}
      </select>
    </label>
  );
});

function districtAddress(view: View) {
  return address({ ...view, block: false, estate: undefined, house: undefined });
}

function WorldHeader({
  onHome,
  view,
  focusedHouse,
  step,
}: {
  onHome: () => void;
  view: View;
  focusedHouse: WorldHouse | undefined;
  step: number;
}) {
  const { t } = useTranslation('world');
  const { estate } = view;
  const breadcrumbs = [
    {
      label: t('riverside'),
      href: estate || view.block ? districtAddress(view) : undefined,
    },
  ];
  if (view.block) {
    breadcrumbs.push({ label: t('block'), href: undefined });
  }
  if (estate) {
    breadcrumbs.push({
      label: t('estateName', { estate }),
      href: focusedHouse ? address({ ...view, house: undefined }) : undefined,
    });
  }
  if (focusedHouse) {
    breadcrumbs.push({
      label: t('labelsDistrict.house', { number: focusedHouse.id }),
      href: undefined,
    });
  }
  return (
    <AppHeader
      onHome={onHome}
      breadcrumbs={breadcrumbs}
      clock={{ instant: worldInstant(step), step }}
    />
  );
}

const hintKey = 'kilovista.world.hint';

function FirstVisitHint() {
  const { t } = useTranslation('world');
  const [visible, setVisible] = useState(() => {
    try {
      return localStorage.getItem(hintKey) !== 'dismissed';
    } catch {
      return true;
    }
  });

  function dismiss() {
    setVisible(false);
    try {
      localStorage.setItem(hintKey, 'dismissed');
    } catch {
      // The hint can still be dismissed when browser storage is disabled.
    }
  }

  return visible ? (
    <div className="game-news start-hint">
      <UiIcon name="info" />
      <span>{t('firstVisit')}</span>
      <button type="button" aria-label={t('dismissHint')} onClick={dismiss}>
        ×
      </button>
    </div>
  ) : null;
}

function WorldHeading({ state, start = false }: Pick<WorldStep, 'state'> & { start?: boolean }) {
  const { t } = useTranslation('world');
  const { view } = state;
  const heading = useRef<HTMLHeadingElement>(null);
  useLayoutEffect(() => {
    if (!start) {
      heading.current?.focus({ preventScroll: true });
    }
  }, [start, view.estate, view.block]);
  const nested = view.estate || view.block;
  const title = view.estate
    ? t('estateName', { estate: view.estate })
    : t(start ? 'riverside' : 'cases.freePlay.title');
  return (
    <>
      {nested && <BackLink href={districtAddress(view)}>{t('cases.freePlay.title')}</BackLink>}
      <div className="world-heading">
        <h1 ref={heading} tabIndex={-1} id="world-heading">
          {view.block ? t('building') : title}
        </h1>
        <p className="world-question">
          {!view.block && <span>{t('question')}</span>}
          <output>{state.pending && t('updating')}</output>
        </p>
      </div>
      {state.unavailable && (
        <div className="world-unavailable" role="alert">
          {t('unavailable')}{' '}
          <button type="button" className="world-house-back" onClick={state.retry}>
            {t('labelsEstate.retry')}
          </button>
        </div>
      )}
    </>
  );
}

function WorldControls({
  back,
  systems,
  state,
  energyFlow,
  gridLimits,
  setEnergyFlow,
  setGridLimits,
}: {
  back: () => void;
  systems: React.ReactNode;
  state: ReturnType<typeof useWorldView>;
  energyFlow: boolean;
  gridLimits: boolean;
  setEnergyFlow: (value: boolean) => void;
  setGridLimits: (value: boolean) => void;
}) {
  const { t } = useTranslation('world');
  const { run, view, change, houseId, picker, selectHouse } = state;
  const layers = (
    <WorldLayers
      energyFlow={energyFlow}
      gridLimits={gridLimits}
      onEnergyFlow={setEnergyFlow}
      onGridLimits={setGridLimits}
    />
  );
  const levers = <WorldLevers view={view} change={change} />;
  return (
    <section className="world-panel world-controls" aria-labelledby="world-heading">
      <WorldHeading state={state} />
      {!run && !view.block && (
        <button className="tutorial-link" type="button" onClick={back}>
          {t('backToStart', { ns: 'shell' })}
        </button>
      )}
      {systems}
      {view.block ? (
        <details className="block-levers">
          <summary>{t('levers')}</summary>
          {levers}
          {layers}
        </details>
      ) : (
        levers
      )}
      {run && (
        <WorldHousePicker
          houses={run.houses}
          picker={picker}
          houseId={houseId}
          onSelect={selectHouse}
        />
      )}
      {!view.block && layers}
    </section>
  );
}

const WorldLevers = memo(function WorldLevers({
  view,
  change,
}: Pick<ReturnType<typeof useWorldView>, 'view' | 'change'>) {
  const { t, i18n } = useTranslation('world');
  const { nightShare, timers, batteryShare } = view;
  const percent = useMemo(
    () => new Intl.NumberFormat(i18n.language, { style: 'percent' }),
    [i18n.language],
  );
  return (
    <>
      {view.block && <p className="world-question">{t('question')}</p>}
      <div className="world-lever">
        <label htmlFor="world-night-share">
          <UiIcon name="moon" />
          {view.block || view.estate ? t('share') : t('game.plan.night')}
        </label>
        <strong aria-hidden="true">{percent.format(nightShare)}</strong>
        <Slider
          ticks={20}
          id="world-night-share"
          aria-label={t('share')}

          min={0}
          max={100}
          step={5}
          value={Math.round(nightShare * 100)}
          aria-valuetext={percent.format(nightShare)}
          onChange={(event) => change({ nightShare: event.currentTarget.valueAsNumber / 100 })}
        />
      </div>
      <div className="world-share-ticks" aria-hidden="true">
        {[0, 0.5, 1].map((value) => (
          <span key={value}>{percent.format(value)}</span>
        ))}
      </div>
      <fieldset className="world-timers">
        <legend>
          <UiIcon name="clock" />
          {t('timers')}
        </legend>
        {timerModes.map((mode) => (
          <button
            type="button"
            key={mode}
            aria-pressed={mode === timers}
            onClick={() => change({ timers: mode })}
          >
            {t(mode)}
          </button>
        ))}
      </fieldset>
      <fieldset className="world-timers world-batteries">
        <legend>
          <UiIcon name="battery" />
          {t('batteries')}
        </legend>
        {[0, 0.25, 0.5, 0.75, 1].map((value) => (
          <button
            type="button"
            key={value}
            aria-pressed={value === batteryShare}
            onClick={() => change({ batteryShare: value })}
          >
            {percent.format(value)}
          </button>
        ))}
      </fieldset>
    </>
  );
});

function leaveCase(state: WorldStep['state']) {
  if (gameEntry().fromRiverside) {
    history.back();
  } else {
    state.change({ caseId: undefined });
  }
}
