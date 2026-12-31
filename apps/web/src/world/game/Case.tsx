// SPDX-FileCopyrightText: 2026 Kilovista contributors
// SPDX-License-Identifier: Apache-2.0

import { Suspense, useEffect, useRef } from 'react';
import { useTranslation } from 'react-i18next';
import type { CaseReplay } from '../../api/client';
import { CaseHeader } from './CaseHeader';
import { PrimaryButton } from '../../ui/PrimaryButton';
import { Slider } from '../../ui/Slider';
import { UiIcon } from '../../ui/UiIcon';
import { PageLayout } from '../../ui/PageLayout';
import { useDisplay, useMinutes } from '../display-clock';
import { Star, type Entry } from './CaseParts';
import { clock } from '../../ui/format';
import { useReplay, useCase, type Session } from './use-case';
import type { Presentation, ResidentCase, Setting } from './cases';

import { GoalRow, Hint, Verdict, Ways } from './Outcome';
import { advice } from './case-hint';

type Props = {
  item: ResidentCase;
  leave: () => void;
  record: (n: number) => void;
  skip?: (() => void) | undefined;
  next: Pick<Entry, 'title' | 'icon' | 'open'>;
};
type Panel = { game: Session; copy: Presentation };

function Stars({ copy }: Pick<Panel, 'copy'>) {
  return (
    <>
      {copy.settings[0].help && (
        <details className="compact-goals">
          <summary>
            {copy.goals.map(({ name }) => (
              <b key={name}>
                <Star />
                {name}
              </b>
            ))}
            <UiIcon name="chevronRight" />
          </summary>
        </details>
      )}
      <div className="case-stars">
        {copy.goals.map(({ name, index, target, voltage }) => {
          return (
            <div key={index}>
              <Star />
              <b>
                {name}
                {voltage && <span className="connection-voltage">{voltage}</span>}
              </b>
              <span>{target}</span>
            </div>
          );
        })}
      </div>
    </>
  );
}
function tileLength(labels: string[]) {
  const longest = Math.max(...labels.map((text) => text.length));
  return longest > 4 ? 'medium' : 'short';
}

function Control({
  game,
  setting,
  index,
  described,
}: {
  described: boolean;
  game: Session;
  setting: Setting;
  index: number;
}) {
  const { label, icon, labels, form, icons, help, cheap } = setting;
  const { positions, send, heading } = game;
  const focus = {
    ref: index === 0 ? heading : undefined,
    'aria-describedby': described ? 'outcome-hint' : undefined,
  };
  const selected = positions[setting.index]!;
  const id = 'setting-' + index;
  function choose(i: number) {
    send({ positions: positions.with(setting.index, i) });
  }
  if (form === 'hours') {
    const max = labels.length - 1;
    return (
      <div className="case-time">
        <h2 {...focus} tabIndex={-1}>
          <UiIcon name={icon} />
          {label}
          <strong>{labels[selected]}</strong>
        </h2>
        <Slider
          {...(cheap ? { cheap: [(100 * cheap.from) / max, 100] as const } : {})}
          ticks={max}
          min={0}
          max={max}
          step={1}
          id={id}
          value={selected}
          aria-label={label}
          aria-valuetext={labels[selected]}
          aria-describedby={cheap ? 'cheap-rate' : undefined}
          onChange={(event) => choose(event.currentTarget.valueAsNumber)}
        />
        <div className="case-rate">
          {labels[0]}
          <span id="cheap-rate">{cheap?.label}</span>
          {labels.at(-1)}
        </div>
      </div>
    );
  }
  return (
    <>
      <h2 tabIndex={-1} {...focus} id={id}>
        <UiIcon name={icon} />
        {label}
      </h2>
      <div
        role="radiogroup"
        aria-labelledby={id}
        className="case-rules"
        data-form={form}
        data-length={form === 'tiles' ? tileLength(labels) : undefined}
      >
        {labels.map((text, i) => (
          <label key={i}>
            <input type="radio" name={id} checked={selected === i} onChange={() => choose(i)} />
            {icons && <UiIcon name={icons[i]!} />}
            {form === 'tiles' ? <span>{text}</span> : text}
            {selected === i && <UiIcon name="check" className="selected" />}
          </label>
        ))}
      </div>
      {help && (
        <details className="case-help">
          <summary>{help.title}</summary>
          {help.items.map((text, i) => (
            <p key={text}>
              <b>{labels[i]}</b> · {text}
            </p>
          ))}
        </details>
      )}
    </>
  );
}

function plan({ game, copy }: Panel) {
  return copy.previous ?? copy.settings.map((s) => s.labels[game.positions[s.index]!]).join(' · ');
}
function Playback({ game, copy }: Panel) {
  const { t, step, frame, heading, length, send, data } = game;
  useMinutes(copy.timeline ? undefined : step);
  const { from, to } = copy.timeline ?? {
    from: clock(data.startStep, true),
    to: clock(data.endStep, true),
  };
  const progress = useRef<HTMLProgressElement>(null);
  const thumb = useRef<HTMLSpanElement>(null);
  useDisplay((position) => {
    const bar = progress.current;
    if (bar) {
      bar.value = position - data.startStep;
      thumb.current?.style.setProperty('--position', (100 * bar.value) / length + '%');
    }
  });
  return (
    <>
      <h2 ref={heading} tabIndex={-1}>
        <UiIcon name={copy.timeline ? 'moon' : game.sky} />
        {copy.timeline?.title ?? <time data-minute>{clock(step)}</time>}
        <span>{copy.status}</span>
      </h2>
      <div className="case-progress">
        <progress ref={progress} max={length} value={frame} aria-labelledby="case-title" />
        <span ref={thumb} style={{ left: 'var(--position,' + (100 * frame) / length + '%)' }} />
      </div>
      <div className="case-rate">
        {from}
        <span>{to}</span>
      </div>
      {typeof copy.readings === 'string' ? (
        <p className="case-carried">{copy.readings}</p>
      ) : (
        copy.readings
      )}
      <p className="case-previous">{plan({ game, copy })}</p>
      <PrimaryButton icon="skip" onClick={() => send('skip')}>
        {t('game.skip')}
      </PrimaryButton>
    </>
  );
}

function Scores({ game, copy }: Panel) {
  const { scores, cause } = game;
  return (
    <div>
      {copy.goals.map(({ index, name, value }) => {
        const score = scores[index]!;
        return (
          <GoalRow
            key={index}
            state={score.earned ? 'ok' : 'no'}
            name={name}
            value={value}
            why={cause && score.cause === cause ? copy.why : undefined}
          />
        );
      })}
    </div>
  );
}
function Result({ game, copy, leave, next, skip }: Panel & Pick<Props, 'leave' | 'next' | 'skip'>) {
  const { t, send, heading, scores, stars } = game;
  const won = stars === scores.length;
  const again = () => send('again');
  const tip = advice(game, copy);
  const secondary = won ? again : skip;
  return (
    <div className="outcome">
      <Verdict
        ref={heading}
        won={won}
        title={t(won ? 'outcome.won' : 'outcome.lost')}
        stars={stars}
        total={scores.length}
        line={won ? t('outcome.solved', { plan: plan({ game, copy }) }) : t('outcome.solve')}
      />
      <Scores game={game} copy={copy} />
      {won && <div className="outcome-why">{copy.why}</div>}
      {tip && <Hint label={t('outcome.hint')}>{tip}</Hint>}
      <Ways
        primary={
          won
            ? { icon: next.icon, onClick: next.open, children: next.title }
            : { icon: 'sliders', onClick: again, children: t('outcome.change') }
        }
      >
        {secondary && (
          <button type="button" onClick={secondary}>
            {t(won ? 'outcome.again' : 'outcome.skip')}
          </button>
        )}
        <button type="button" onClick={leave}>
          {t('cases.back')}
        </button>
      </Ways>
    </div>
  );
}

export default function Case(props: Props) {
  const { item, leave } = props;
  const { data, retry } = useReplay(item.id);
  const { t } = useTranslation('world');
  useEffect(() => {
    function escape(e: KeyboardEvent) {
      if (e.key === 'Escape' && !e.defaultPrevented) {
        leave();
      }
    }
    window.addEventListener('keydown', escape);
    return () => window.removeEventListener('keydown', escape);
  }, [leave]);
  return (
    <PageLayout
      className="case-page"
      header={<CaseHeader item={props.item} leave={props.leave} />}
      headingId="case-title"
      mainClassName="case-stage"
    >
      {data ? (
        <Loaded data={data} {...props} />
      ) : (
        <div className="case-panel">
          <PrimaryButton icon="refresh" disabled={data === undefined} onClick={retry}>
            {t(data === undefined ? 'game.loading' : 'game.retry')}
          </PrimaryButton>
        </div>
      )}
    </PageLayout>
  );
}
function Loaded({ data, item, record, leave, next, skip }: Props & { data: CaseReplay }) {
  const game = useCase(data, item.season, item.defaults, record);
  const { phase, send } = game;
  const copy = item.present(game);
  const tip = phase === 'plan' ? advice(game, copy) : undefined;
  return (
    <>
      <Suspense fallback={<div />}>
        <item.Scene game={game} />
      </Suspense>
      <div className="case-panel" data-case={item.site} key={phase} data-phase={phase}>
        {phase === 'plan' ? (
          <>
            {tip && <Hint label={game.t('outcome.hint')}>{tip}</Hint>}
            {copy.settings.map((setting, index) => (
              <Control
                described={!!tip && index === 0}
                key={index}
                game={game}
                setting={setting}
                index={index}
              />
            ))}
            <Stars copy={copy} />
            <PrimaryButton icon="play" onClick={() => send('play')}>
              {copy.run}
            </PrimaryButton>
          </>
        ) : phase === 'play' ? (
          <Playback game={game} copy={copy} />
        ) : (
          <Result game={game} copy={copy} leave={leave} next={next} skip={skip} />
        )}
      </div>
    </>
  );
}
