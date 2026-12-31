// SPDX-FileCopyrightText: 2026 Kilovista contributors
// SPDX-License-Identifier: Apache-2.0

import { gameEntry } from './game-history';
import { lazy, Suspense, useLayoutEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { PageLoading } from '../ui/PageLoading';
import { worldEstateRequested } from './view-state';
import '../App.css';

const WorldEstate = lazy(() =>
  import('../world/WorldEstate').then((module) => ({ default: module.WorldEstate })),
);

function entrySearch() {
  const { search } = location;
  return worldEstateRequested(new URLSearchParams(search)) ? search : '';
}

export function EntryRoutes() {
  const { t } = useTranslation();
  const [search, setSearch] = useState(entrySearch);
  const [initialSearch] = useState(() => location.search);
  useLayoutEffect(() => {
    function sync() {
      const next = entrySearch();
      if (new URLSearchParams(next).has('case') && !gameEntry().fromRiverside) {
        history.replaceState(null, '', location.pathname);
        history.pushState({ fromRiverside: true }, '', location.pathname + next);
      }
      if (location.search && !next) {
        history.replaceState(null, '', location.pathname);
      }
      setSearch(next);
    }
    sync();
    window.addEventListener('popstate', sync);
    return () => window.removeEventListener('popstate', sync);
  }, []);
  return (
    <Suspense fallback={<PageLoading settingsDisabled message={t('app.opening')} />}>
      <WorldEstate search={search} initialSearch={initialSearch} />
    </Suspense>
  );
}
