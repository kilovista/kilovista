// SPDX-FileCopyrightText: 2026 Kilovista contributors
// SPDX-License-Identifier: Apache-2.0

import { useTranslation } from 'react-i18next';
import type { CampaignReason } from '../../api/client';
import { clock as time } from '../../ui/format';

export function useCampaignClock() {
  const { t } = useTranslation('world');
  function explain({ key, site, step }: CampaignReason) {
    const battery =
      site === 'SUBSTATION'
        ? t('game.reason.stationBattery')
        : t('game.reason.estateBattery', { site });
    return t(`game.reason.${key}`, { site, battery, time: time(step, true) });
  }
  return { time, explain };
}
