// SPDX-FileCopyrightText: 2026 Kilovista contributors
// SPDX-License-Identifier: Apache-2.0

import { Component, type ReactNode } from 'react';
import { resources } from '../i18n/resources';
import { PageLayout } from '../ui/PageLayout';

// This fallback must work even when a lazy import or translation lookup failed.
export class AppErrorBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  render() {
    if (!this.state.failed) {
      return this.props.children;
    }
    const language = document.documentElement.lang === 'pl' ? 'pl' : 'en';
    const { app } = resources[language].common;
    return (
      <PageLayout header={null} headingId="load-error">
        <h1 id="load-error">{app.unavailable}</h1>
        <p role="alert">{app.recover}</p>
        <button type="button" onClick={() => location.reload()}>
          {app.reload}
        </button>
        <p>
          <a href="/">{resources[language].shell.backToStart}</a>
        </p>
      </PageLayout>
    );
  }
}
