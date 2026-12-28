// SPDX-FileCopyrightText: 2026 Kilovista contributors
// SPDX-License-Identifier: Apache-2.0

import type { ReactNode } from 'react';
import './Shell.css';

export function BackLink({ href, children }: Readonly<{ href: string; children: ReactNode }>) {
  return (
    <a className="kv-back-link" href={href}>
      <span aria-hidden="true">←</span>
      {children}
    </a>
  );
}
