// SPDX-FileCopyrightText: 2026 Kilovista contributors
// SPDX-License-Identifier: Apache-2.0

import type { RivalAdvice, RivalChange } from '../../api/client';
import type { useLabels } from './WorldGame';
import { seasons } from './finale-state';
import type { explain } from './year-field';

type Labels = Pick<ReturnType<typeof useLabels>, 't' | 'name'>;
type Area = NonNullable<ReturnType<typeof explain>>;
type Item = 'B' | 'C' | 'I' | 'T' | 'W' | 'TS' | 'BS';
const capital = (s: string) => s[0]!.toUpperCase() + s.slice(1);
function product({ t }: Labels, k: Item) {
  switch (k) {
    case 'TS':
    case 'BS': {
      const shop = k === 'TS' ? t('future.TS') : t('game.B');
      const phrase = t(`years.gen${k}`);
      return phrase.endsWith(shop.toLowerCase()) ? capital(phrase) : shop;
    }
    case 'W':
      return t(`future.${k}`);
    case 'B':
      return t('years.battery');
    default:
      return t(`years.${k}`);
  }
}
export function itemLabel(labels: Labels, item: string, enabled = true) {
  const { t } = labels;
  if (item === 'night') {
    return t('years.charging', { level: enabled ? 100 : 50 });
  }
  if (item === 'spread') {
    return t(enabled ? 'years.spread' : 'years.sync');
  }
  const station = item.endsWith('S');
  const k = (station ? item : item[0]) as Item;
  return (enabled ? product(labels, k) : t(`years.gen${k}`)) + (station ? '' : ' ' + item[1]);
}
export function adviceText(labels: Labels, advice: RivalAdvice) {
  const { t } = labels;
  if (!advice.change) {
    return t(advice.best > 5 ? 'years.challenge' : 'years.best');
  }
  const { changes, gain } = advice.change;
  const label = (c: RivalChange) => itemLabel(labels, c.item, c.enabled);
  const removed = changes.filter((c) => !c.enabled && !['night', 'spread'].includes(c.item));
  const add = changes
    .filter((c) => !removed.includes(c))
    .map(label)
    .join(' + ');
  const remove = removed.map(label).join(' + ');
  const items =
    remove && add ? t('years.swap', { add, remove }) : add || t('years.remove', { item: remove });
  return t('years.gain', { items, count: gain });
}
function seasonText({ t }: Labels, a: Area, when: boolean) {
  const season = (i: number) => {
    const s = seasons[a.days[i]! % 4]!;
    return when ? t(`future.whenSeason.${s}`) : t(`game.seasons.${s}`).toLowerCase();
  };
  return a.label === 'pair' ? t('years.and', { a: season(0), b: season(250) }) : season(0);
}
export function areaLabel(labels: Labels, a: Area) {
  const { t } = labels;
  if (a.label === 'pair' || a.label === 'season') {
    return capital(seasonText(labels, a, false));
  }
  if (a.kind === 'solar') {
    return capital(t('years.solar'));
  }
  return t(`years.${a.label}`) + ' ' + t(a.kind === 'departure' ? 'years.day' : `years.${a.kind}`);
}
function location({ t }: Labels, site: NonNullable<Area['site']>) {
  if (site === 'BLOCK') {
    return t('years.atBlock');
  }
  if (site === 'SUBSTATION') {
    return t('years.atStation');
  }
  return t('years.atEstate', { estate: site });
}
export function badDays(t: Labels['t'], n: number, total: number, language: string) {
  return t(total >= 100 && total < 200 && language === 'pl' ? 'years.hundred' : 'future.fraction', {
    n,
    total,
  });
}
export function savedSeason(
  t: Labels['t'],
  season: (typeof seasons)[number],
  count: number,
  nights: boolean,
) {
  const adjective = nights && count === 1 ? 'nightAdj' : 'dayAdj';
  return t(`rival.${adjective}.${season}`, { count });
}

export function savingVerb(t: Labels['t'], sentence: string, item: string) {
  return item.startsWith('I') ? sentence.replace(t('years.saves'), t('years.save')) : sentence;
}
function lossCount({ t }: Labels, a: Area) {
  const values = { n: a.overall ?? a.matches, total: a.lost };
  if (a.lost === 2 && values.n === 2) {
    return t('years.bothLost');
  }
  return values.n === a.lost
    ? t('years.all', values)
    : t(a.lost >= 100 && a.lost < 200 ? 'years.hundred' : 'years.some', values);
}
function counted(labels: Labels, a: Area, site: string) {
  const { t } = labels;
  const kind = a.kind === 'departure' ? 'day' : a.kind;
  const losses = lossCount(labels, a);
  const at = location(labels, a.site!);
  if (a.overall) {
    return t('years.count', { losses, site: at, area: t(`years.${kind}`) });
  }
  if (a.lost === 1) {
    return t('years.one', { time: t(`years.one_${kind}`), site: at });
  }
  if (a.label === 'season' || a.label === 'pair') {
    return t('years.seasonCount', {
      losses,
      site,
      time: t(`years.${kind}`),
      season: seasonText(labels, a, true),
    });
  }
  return t('years.count', { losses, site: at, area: areaLabel(labels, a).toLowerCase() });
}
export function describe(labels: Labels, a: Area | undefined) {
  const { t, name } = labels;
  if (!a) {
    return t('years.perfect');
  }
  if (!a.site || a.kind === 'departure') {
    return t('years.departure');
  }
  const station = a.site === 'SUBSTATION';
  const site = station ? t('years.subject') : name(a.site);
  if (a.style === 'place' || (a.matches === 1 && a.lost === 2)) {
    return t('years.place', { site, time: t(`years.when_${a.kind}`) });
  }
  if (a.style === 'count') {
    return counted(labels, a, station ? site.toLowerCase() : site);
  }
  return t(a.label === 'season' ? 'years.single' : 'years.overload', {
    area: areaLabel(labels, a),
    site: station ? t('years.station') : site,
  });
}

export function comparisonText(
  labels: Labels,
  result: Awaited<ReturnType<typeof import('./year-replay').compare>>,
  nights: boolean,
) {
  const { t } = labels;
  const { tie, better, gap, credit } = result;
  const title = tie ? t('years.tie') : t('years.gap', { name: better.name, count: gap });
  if (tie || !credit) {
    return { title };
  }
  const count = credit.days.length;
  const sentence = t(nights ? 'rival.nights' : 'rival.saved', {
    count,
    item: itemLabel(labels, credit.item),
    season: savedSeason(t, credit.season, count, nights),
  });
  return {
    title,
    credit: savingVerb(t, sentence, credit.item),
  };
}
