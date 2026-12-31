// SPDX-FileCopyrightText: 2026 Kilovista contributors
// SPDX-License-Identifier: Apache-2.0

import { gameEntry, backBy } from '../../navigation/game-history';
import { AppHeader } from '../../ui/AppHeader';
import { useReadScope } from './use-read-scope';
import { useState, useRef, useEffect, useLayoutEffect } from 'react';
import { PrimaryButton } from '../../ui/PrimaryButton';
import type { CampaignWeather, RivalAdvice } from '../../api/client';
import { SeasonIcon, useLabels } from './WorldGame';
import { Tags } from './Finale';
import { seasons, place, startTrial, order, type Trial } from './finale-state';
import { type Game } from './world-game';

import { identity, years, renameYear, saveYear, type Year } from './year-store';
import { api, replayYear, compare, type Source } from './year-replay';
import { decode } from './year-code';
import { explain } from './year-field';
import { Detail, Versus, Title, fresh } from './YearDetail';
import './Years.css';

export type Archive =
  | { year: Year; weather: CampaignWeather; advice?: RivalAdvice & { after?: string } }
  | { comparison: Awaited<ReturnType<typeof compare>> };
export type Launch = (game: Game, trial?: Trial, mode?: 'day' | 'rival') => void;
export type Library = { source: Source; game: Game; open: (a: Archive) => void; launch: Launch };
function Name({ year, commit }: { year: Year; commit: (name: string) => void }) {
  const { t } = useLabels();
  const field = useRef<HTMLInputElement>(null);
  const pencil = useRef<HTMLButtonElement>(null);
  const [editing, edit] = useState(false);
  const [error, set] = useState(false);
  const id = identity(year);
  useLayoutEffect(() => {
    if (!editing) {
      return;
    }
    const input = field.current!;
    input.select();
    const persist = () => {
      const row = years().find((y) => identity(y) === id);
      if (row && input.value.trim()) {
        renameYear(row, input.value);
      }
    };
    window.addEventListener('popstate', persist, true);
    window.addEventListener('pagehide', persist);
    return () => {
      persist();
      window.removeEventListener('popstate', persist, true);
      window.removeEventListener('pagehide', persist);
    };
  }, [editing, id]);
  function finish() {
    const name = field.current!.value.trim() || year.name;
    edit(false);
    const ok = renameYear(year, name);
    set(!ok);
    if (ok && name !== year.name) {
      commit(name);
    }
  }
  return (
    <>
      {editing ? (
        <input
          ref={field}
          aria-label={t('years.rename')}
          maxLength={24}
          defaultValue={year.name}
          onBlur={(e) => {
            finish();
            if (!e.relatedTarget) {
              queueMicrotask(() => pencil.current?.focus());
            }
          }}
          onKeyDown={(e) => {
            if (e.key === 'Escape' || e.key === 'Enter') {
              e.preventDefault();
              if (e.key === 'Escape') {
                e.currentTarget.value = year.name;
              }
              pencil.current?.focus();
            }
          }}
        />
      ) : (
        <span className="year-name" title={year.name}>
          {year.name}
        </span>
      )}
      <button
        type="button"
        className="year-pencil"
        aria-label={t('years.edit')}
        ref={pencil}
        onClick={() => edit(true)}
      >
        ✎
      </button>
      {error && <small role="alert">{t('years.failed')}</small>}
    </>
  );
}
function Header({ archive, open }: { archive?: Archive; open: Library['open'] }) {
  const home = () => backBy(gameEntry().listDepth ?? 1);
  const { t } = useLabels();
  return (
    <AppHeader
      onHome={home}
      place={t('riverside')}
      exit={{
        icon: 'back',
        label: t(archive ? 'years.title' : 'cases.start'),
        onClick: archive ? () => history.back() : home,
      }}
    >
      {archive && 'year' in archive && (
        <div className="year-heading">
          <Name
            year={archive.year}
            commit={(name) => open({ ...archive, year: { ...archive.year, name } })}
          />
        </div>
      )}
    </AppHeader>
  );
}
export function currentArchive(a?: Archive) {
  if (!a) {
    return;
  }
  const rows = years();
  if ('comparison' in a) {
    const { newer, older } = a.comparison;
    return [newer, older].every((y) => rows.some((r) => r.date === y.date && r.name === y.name))
      ? a
      : undefined;
  }
  const year = rows.find((y) => identity(y) === identity(a.year));
  if (!year) {
    return;
  }
  return {
    ...a,
    year,
    advice: year.date === a.year.date && year.safe === a.year.safe ? a.advice : undefined,
  };
}
function archiveChanges(change: RivalAdvice['change'] | undefined, item?: string) {
  if (change) {
    return change.changes.flatMap((c) => place(c.item) ?? []);
  }
  return item ? [place(item)!] : undefined;
}
export function yearFrame(
  source: Source,
  game: Game,
  archive: Archive | undefined,
  open: Library['open'],
  launch: Launch,
) {
  const props = { source, game, open, launch };
  const single = archive && 'year' in archive ? archive : undefined;
  const comparison = archive && 'comparison' in archive ? archive.comparison : undefined;
  const change = single?.advice?.change;
  const changed = archiveChanges(change, comparison?.credit?.item);
  const marker = single && !change ? explain(single.year.days, single.weather)?.site : undefined;
  const alarm =
    single && single.year.safe < source.rules.finale.starLimits[0]! ? marker : undefined;
  const plan = single?.year.finale ?? comparison?.better.finale;
  const equipment = order.slice(0, 9).filter((k) => plan?.items.includes(k));
  return {
    header: <Header archive={archive} open={open} />,
    news: null,
    mood: {
      archive: true,
      archiveSite: marker,
      season: seasons[0],
      panels: source.rules.seasons[3]!.panels,
      equipment: equipment as Game['selection']['owned'],
      added: [],
      summary: false,
      alarm,
      changed,
    },
    tags: (
      <Tags
        trial={{ ...startTrial(game), phase: 'result' }}
        marker={marker}
        alarm={alarm}
        changed={changed}
      />
    ),
    futurePanel: (
      <section className="game-panel future years" data-phase="plan">
        {single ? (
          <Detail {...props} archive={single} />
        ) : comparison ? (
          <Versus {...props} result={comparison} />
        ) : (
          <List {...props} />
        )}
      </section>
    ),
  };
}
function List({ source, open, launch }: Library) {
  const { t } = useLabels();
  const [rows, refresh] = useState(years);
  // Reloading a saved race can also return to an archive with no selection.
  useLayoutEffect(() => {
    if (gameEntry().screen === 'archive') {
      history.replaceState({ ...gameEntry(), screen: 'years' }, '');
    }
  }, []);
  // A Back navigation can mount this list before the heading's cleanup saves its draft.
  useLayoutEffect(() => {
    queueMicrotask(() => refresh(years()));
  }, []);
  const [checked, check] = useState<Year[]>([]);
  const [code, edit] = useState<string>();
  const [message, say] = useState('');
  const [busy, wait] = useState(false);
  const formOpen = code !== undefined;
  const { entry, input } = useCodeFocus(formOpen);
  const selected = rows.filter((y) => checked.includes(y));
  const beginRead = useReadScope();
  async function run(task: (signal: AbortSignal) => Promise<void>) {
    const signal = beginRead();
    wait(true);
    say('');
    try {
      await task(signal);
    } catch {
      if (!signal.aborted) {
        say(t('years.retry'));
      }
    } finally {
      if (!signal.aborted) {
        wait(false);
      }
    }
  }
  function closeCode(e: React.KeyboardEvent) {
    if (e.key === 'Escape') {
      e.preventDefault();
      edit(undefined);
      say('');
    }
  }
  async function load(signal: AbortSignal) {
    const request = decode(code ?? '');
    if (!request || request.version !== source.rules.version) {
      return say(t('years.wrong'));
    }
    const result = await replayYear(source, request, signal);
    if (!result) {
      return say(t('years.cost'));
    }
    if (!saveYear(result.trial, t('years.code'))) {
      return say(t('years.failed'));
    }
    refresh(years());
    edit(undefined);
    check([]);
    say(t('years.saved'));
  }
  async function view(year: Year, signal: AbortSignal) {
    const weather = await api(signal).getCampaignWeather(year.seed);
    signal.throwIfAborted();
    if (weather.version !== year.version) {
      return say(t('years.retry'));
    }
    open({ year, weather });
  }
  async function both(signal: AbortSignal) {
    const [newer, older] = selected;
    if (newer && older) {
      const comparison = await compare(newer, older, api(signal));
      signal.throwIfAborted();
      open({ comparison });
    }
  }
  return (
    <>
      <Title text={t('years.title')} />
      <div className="game-body year-list">
        {!rows.length && <p>{t('years.empty')}</p>}
        {rows.map((y) => {
          return (
            <div className="year-card" key={identity(y)}>
              <input
                type="checkbox"
                aria-label={t('years.select', { name: y.name })}
                checked={checked.includes(y)}
                disabled={busy || (!checked.includes(y) && checked.length === 2)}
                onChange={(e) =>
                  check(e.target.checked ? [...checked, y] : checked.filter((row) => row !== y))
                }
              />
              <button
                type="button"
                disabled={busy}
                onClick={() => void run((signal) => view(y, signal))}
              >
                <span>
                  <strong>{y.name}</strong>
                  <b>
                    {y.safe} {t('future.days', { count: y.safe })}
                  </b>{' '}
                  ›
                </span>
                {/* The rating combines styled text groups into one accessible image. */}
                {/* oxlint-disable-next-line jsx-a11y/prefer-tag-over-role */}
                <i role="img" aria-label={t('game.score.stars', { n: y.stars, total: 15 })}>
                  {[0, 5, 10].map((start) => {
                    const filled = Math.min(5, Math.max(0, y.stars - start));
                    return (
                      <span key={start}>
                        {'★'.repeat(filled)}
                        <em>{'☆'.repeat(5 - filled)}</em>
                      </span>
                    );
                  })}
                </i>
                <span>
                  {seasons.map((s, i) => {
                    const safe = Array.from(y.days).filter(
                      (d, j) => j % 4 === i && d === '.',
                    ).length;
                    return (
                      <span key={s}>
                        <SeasonIcon season={s} />
                        <meter min={0} max={250} value={safe} aria-label={t(`game.seasons.${s}`)} />
                      </span>
                    );
                  })}
                </span>
              </button>
            </div>
          );
        })}
      </div>
      {rows.length > 1 && checked.length < 2 && !formOpen && <small>{t('years.tick')}</small>}
      <output>{busy ? t('updating') : message}</output>
      {code === undefined ? (
        <button
          type="button"
          className="year-enter"
          ref={entry}
          onClick={() => {
            edit('');
            say('');
          }}
        >
          {t('years.enter')}
        </button>
      ) : (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void run(load);
          }}
        >
          <input
            aria-label={t('years.enter')}
            placeholder="XXXX-XXXX-XXXX-XXXX"
            value={code}
            ref={input}
            onKeyDown={closeCode}
            onChange={(e) => edit(e.target.value)}
          />
          <button onKeyDown={closeCode} type="submit" disabled={busy}>
            {t('years.load')}
          </button>
        </form>
      )}
      {selected.length === 2 && (
        <PrimaryButton icon="chevronRight" disabled={busy} onClick={() => void run(both)}>
          {t('years.compare')}
        </PrimaryButton>
      )}
      {!rows.length && (
        <PrimaryButton icon="play" onClick={() => launch(fresh(source, gameSeed()))}>
          {t('years.first')}
        </PrimaryButton>
      )}
    </>
  );
}
function gameSeed() {
  return 1 + Math.floor(Math.random() * 2147483647);
}

function useCodeFocus(formOpen: boolean) {
  const entry = useRef<HTMLButtonElement>(null);
  const input = useRef<HTMLInputElement>(null);

  const opened = useRef(false);
  useEffect(() => {
    if (formOpen) {
      input.current?.focus();
      opened.current = true;
    } else if (opened.current) {
      entry.current?.focus();
    }
  }, [formOpen]);
  return { entry, input };
}
