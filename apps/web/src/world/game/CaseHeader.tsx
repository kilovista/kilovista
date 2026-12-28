// SPDX-FileCopyrightText: 2026 Kilovista contributors
// SPDX-License-Identifier: Apache-2.0

import { useTranslation } from 'react-i18next';
import { AppHeader } from '../../ui/AppHeader';
import type { ResidentCase } from './cases';
import './Case.css';

type Props = { item?: Pick<ResidentCase, 'icon' | 'title' | 'place'>; leave: () => void };
export function CaseHeader({ item, leave }: Props) {
  const { t } = useTranslation('world');
  return (
    <AppHeader
      onHome={leave}
      place={t(item?.place ?? 'lesson.hud.house')}
      title={{
        id: item ? 'case-title' : 'world-heading',
        icon: item?.icon ?? 'home',
        label: t(item?.title ?? 'cases.homeSubtitle'),
      }}
      exit={{ icon: 'back', label: t('riverside'), onClick: leave }}
    />
  );
}
