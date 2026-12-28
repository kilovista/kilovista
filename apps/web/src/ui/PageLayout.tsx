// SPDX-FileCopyrightText: 2026 Kilovista contributors
// SPDX-License-Identifier: Apache-2.0

import type { ReactNode } from 'react';
import './Shell.css';

type PageLayoutProps = Readonly<{
  header: ReactNode;
  headingId?: string;
  mainClassName?: string;
  children: ReactNode;
  className?: string;
}>;

export function PageLayout({
  header,
  headingId,
  mainClassName = '',
  children,
  className = '',
}: PageLayoutProps) {
  return (
    <div className={`kv-shell ${className}`}>
      {header}
      <main
        id="main-content"
        className={`kv-page-content ${mainClassName}`}
        tabIndex={-1}
        aria-labelledby={headingId}
      >
        {children}
      </main>
    </div>
  );
}
