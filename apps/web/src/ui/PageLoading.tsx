// SPDX-FileCopyrightText: 2026 Kilovista contributors
// SPDX-License-Identifier: Apache-2.0

import { useTranslation } from 'react-i18next';
import { AppHeader } from './AppHeader';
import { BackLink } from './BackLink';
import { PageLayout } from './PageLayout';

export function PageLoading({
  message,
  settingsDisabled,
}: {
  message: string;
  settingsDisabled?: boolean;
}) {
  const { t } = useTranslation();
  return (
    <PageLayout
      header={
        <AppHeader
          settingsDisabled={settingsDisabled}
          breadcrumbs={[{ label: t('riverside', { ns: 'world' }) }]}
        />
      }
    >
      <BackLink href="/">{t('backToStart', { ns: 'shell' })}</BackLink>
      <h1>{t('opening', { ns: 'shell' })}</h1>
      <output>{message}</output>
    </PageLayout>
  );
}
