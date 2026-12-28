// SPDX-FileCopyrightText: 2026 Kilovista contributors
// SPDX-License-Identifier: Apache-2.0

import { useTranslation } from 'react-i18next';
import type { RivalChange as Change } from '../../api/client';
import type { seasons } from './finale-state';

export function useRivalLabels() {
  const { t, i18n } = useTranslation('world');
  function label({ item, enabled }: Change) {
    if (item === 'night') {
      return t('game.plan.night') + ' ' + (enabled ? '100%' : '50%');
    }
    if (item === 'spread') {
      return t(enabled ? 'STAGGERED' : 'SYNCHRONISED');
    }
    const kind = item[0] as 'B' | 'C' | 'T' | 'I';
    const name =
      item === 'TS' ? t('future.TS') : item.startsWith('W') ? t('future.W') : t(`game.${kind}`);
    return (enabled ? '+ ' : '− ') + name + (item.endsWith('S') ? '' : ' ' + item[1]);
  }
  function earlier(c: Change, reminder = false) {
    const season = t(`future.whenSeason.${c.when as (typeof seasons)[number]}`);
    const item = label(c)
      .replace(/^[+−] /, '')
      .replace(/^./, (l) => l.toLocaleLowerCase(i18n.language));
    const key = c.item === 'night' || c.item === 'spread' ? 'set' : c.enabled ? 'buy' : 'skip';
    return t(reminder ? `rival.reminder.${key}` : `rival.${key}`, { season, item });
  }
  return { label, earlier };
}
